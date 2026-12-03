import { ViteNodeRunner } from 'vite-node/client'
import {
  renderToWebStream as renderToWebStreamDev,
  type SSRContext as VueSSRContext,
} from 'vue/server-renderer'
import {
  renderSSRHeadShell as renderSSRHeadShellDev,
  renderSSRHeadSuspenseChunk as renderSSRHeadSuspenseChunkDev,
} from '@unhead/vue/stream/server'
import {
  createRendererContext,
  getRequestDependencies,
  type RendererContext,
} from 'vue-bundle-renderer/runtime'
import type { Manifest as RendererManifest } from 'vue-bundle-renderer'
import type { App } from 'vue'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { createRequire } from 'node:module'
import { createViteNodeClient } from '../vite/vite-node-client'
import { serializePayload } from './payload'
import { createError, serializeError } from '../runtime'
import { getPublicRuntimeConfig, type RuntimeConfig } from '../config/runtime-config'
import { loadRuntimeConfig } from './config.js'
import { setupRuntimeEnv } from '../config'
import type { VeerSSRContext } from '../types/ssr-context'

await setupRuntimeEnv(process.cwd())

interface VeerViteNodeOptions {
  socketPath: string
  root: string
  entryPath: string
}

const SOCKET_STATE_FILE = `${process.cwd()}/.veer/vite-node-socket-path`

function loadOptions(): VeerViteNodeOptions | null {
  try {
    const raw = readFileSync(SOCKET_STATE_FILE, 'utf-8')
    return JSON.parse(raw) as VeerViteNodeOptions
  } catch {
    return null
  }
}

const HTML_CLOSE = '</div></body></html>'

// noinspection JSUnresolvedLibraryURL
const DEV_CLIENT_SCRIPTS = '<script type="module" src="/.veer/entry-client.ts"></script><script type="module" src="/@vite/client"></script>'

function renderErrorResponse(status: number, message: string): Response {
  const title = status === 404 ? 'Not Found' : 'Internal Server Error'
  return new Response(
    `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><title>${title}</title></head>`
    + `<body style="font-family:sans-serif;padding:2rem"><h1>${status} — ${title}</h1>`
    + `<p>${message.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p></body></html>`,
    {
      status,
      headers: {'Content-Type': 'text/html'},
    },
  )
}

function safeEnqueue(controller: ReadableStreamDefaultController<Uint8Array>, chunk: Uint8Array): void {
  if (controller.desiredSize === null) return
  try {
    controller.enqueue(chunk)
  } catch (err) {
    if ((err as NodeJS.ErrnoException)?.code !== 'ERR_INVALID_STATE') throw err
  }
}

function createRouteStylesTracker() {
  const emitted = new Set<string>()
  return (ssrContext: VeerSSRContext, rendererContext: RendererContext): string => {
    const {styles} = getRequestDependencies(ssrContext as VueSSRContext, rendererContext)
    let html = ''
    for (const key in styles) {
      const resource = styles[key]
      const file = resource.file
      if (emitted.has(file)) continue
      if (file.includes('?inline')) continue
      emitted.add(file)
      const url = rendererContext.buildAssetsURL(file)
      html += `<link rel="stylesheet" crossorigin href="${url}">`
    }
    return html
  }
}

function getEntryClientUrl(rendererContext: RendererContext): string {
  const manifest = rendererContext.manifest
  if (!manifest) return '/.veer/entry-client.ts'
  for (const meta of Object.values(manifest)) {
    if (meta?.isEntry && meta?.module && meta?.file) {
      return rendererContext.buildAssetsURL(meta.file)
    }
  }
  return '/.veer/entry-client.ts'
}

function getEntryClientStyles(rendererContext: RendererContext): string {
  const manifest = rendererContext.manifest
  if (!manifest) return ''
  for (const meta of Object.values(manifest)) {
    if (meta?.isEntry && meta?.css?.length) {
      return meta.css
        .map((file) => `<link rel="stylesheet" crossorigin href="${rendererContext.buildAssetsURL(file)}">`)
        .join('')
    }
  }
  return ''
}

async function loadAppAndManifestDev(
  options: VeerViteNodeOptions,
  ssrContext: VeerSSRContext,
): Promise<{
  app: App,
  manifest: RendererManifest,
  createApp: (ctx: VeerSSRContext) => Promise<App>,
  client: ReturnType<typeof createViteNodeClient>
}> {
  const client = createViteNodeClient(options.socketPath)
  let manifest: RendererManifest
  let entry: { default?: (ssrContext: VeerSSRContext) => Promise<App> | App }
  try {
    const runner = new ViteNodeRunner({
      root: options.root,
      base: '/',
      resolveId: (id, importer) =>
        client.resolve(id, importer) as Promise<{ id: string } | null | undefined>,
      fetchModule: (id) =>
        client.module(id) as Promise<{ code?: string, externalize?: string }>,
    })

    manifest = (await client.manifest() as RendererManifest | null) ?? {}
    entry = await runner.executeFile(options.entryPath) as typeof entry
  } catch (error) {
    await client.close()
    throw error
  }
  if (typeof entry.default !== 'function') {
    await client.close()
    throw new Error(`[veer] entry-server (${options.entryPath}) has no default export function.`)
  }
  const createApp = (ctx: VeerSSRContext) => Promise.resolve(entry.default!(ctx))
  const app = await createApp(ssrContext)
  return {app, manifest, createApp, client}
}

async function loadAppAndManifestProd(
  ssrContext: VeerSSRContext,
): Promise<{ app: App, manifest: RendererManifest, createApp: (ctx: VeerSSRContext) => Promise<App> }> {
  const serverDir = join(process.cwd(), '.output', 'server')
  const ssrUrl = pathToFileURL(join(serverDir, 'ssr', 'index.js')).href
  const manifestUrl = pathToFileURL(join(serverDir, 'client-manifest.mjs')).href
  const [{default: rawCreateApp}, {default: manifest}] = await Promise.all([
    import(/* @vite-ignore */ ssrUrl),
    import(/* @vite-ignore */ manifestUrl),
  ]) as [
    { default: (ssrContext: VeerSSRContext) => Promise<App> | App },
    { default: RendererManifest },
  ]
  const createApp = (ctx: VeerSSRContext) => Promise.resolve(rawCreateApp(ctx))
  const app = await createApp(ssrContext)
  return {app, manifest, createApp}
}

async function loadRenderDependenciesDev() {
  return {
    renderToWebStream: renderToWebStreamDev,
    renderSSRHeadShell: renderSSRHeadShellDev,
    renderSSRHeadSuspenseChunk: renderSSRHeadSuspenseChunkDev,
  }
}

function loadRenderDependenciesProd() {
  const require = createRequire(join(process.cwd(), 'package.json'))
  return {
    renderToWebStream: require('vue/server-renderer').renderToWebStream,
    renderSSRHeadShell: require('@unhead/vue/stream/server').renderSSRHeadShell,
    renderSSRHeadSuspenseChunk: require('@unhead/vue/stream/server').renderSSRHeadSuspenseChunk,
  }
}

async function renderApp(
  request: Request,
  ssrContext: VeerSSRContext,
  app: App,
  manifest: RendererManifest,
  createApp: (ctx: VeerSSRContext) => Promise<App>,
  isDev: boolean,
  configScript: string,
  updateManifest?: () => Promise<RendererManifest | null>,
): Promise<Response> {
  try {
    const rendererContext = createRendererContext({manifest})

    if (ssrContext._renderResponse) {
      return ssrContext._renderResponse
    }

    if (ssrContext._spa) {
      const entryUrl = getEntryClientUrl(rendererContext)
      const entryStyles = isDev ? '' : getEntryClientStyles(rendererContext)
      const entryScript = isDev
        ? DEV_CLIENT_SCRIPTS
        : `<script type="module" src="${entryUrl}"></script>`
      const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0" />${entryStyles}</head><body><div id="app"></div><script>window.__VEER__=${configScript};</script>${entryScript}</body></html>`
      return new Response(html, {headers: {'Content-Type': 'text/html'}})
    }

    const {renderToWebStream, renderSSRHeadShell, renderSSRHeadSuspenseChunk} = isDev
      ? await loadRenderDependenciesDev()
      : loadRenderDependenciesProd()

    const encoder = new TextEncoder()
    const isRenderingErrorPage = Boolean(ssrContext.error)
    const vueStream = renderToWebStream(app, ssrContext as VueSSRContext)
    const reader = vueStream.getReader()

    let firstChunk: Uint8Array | undefined
    const firstResult = await reader.read().catch((error: unknown) => {
      reader.releaseLock()
      return Promise.reject(error)
    })
    if (!firstResult.done) firstChunk = firstResult.value

    if (ssrContext._renderResponse) {
      reader.cancel().catch(() => {
      })
      return ssrContext._renderResponse
    }

    if (ssrContext.error && !isRenderingErrorPage) {
      reader.cancel().catch(() => {
      })
      const errorApp = await createApp(ssrContext)
      return renderApp(request, ssrContext, errorApp, manifest, createApp, isDev, configScript, updateManifest)
    }

    if (updateManifest) {
      const updatedManifest = await updateManifest()
      if (updatedManifest) rendererContext.updateManifest(updatedManifest)
    }

    const head = ssrContext.head!
    const renderRouteStyles = createRouteStylesTracker()
    const routeStyles = renderRouteStyles(ssrContext, rendererContext)
    const shellHtml = renderSSRHeadShell(
      head,
      '<!DOCTYPE html><html lang="en"><head>'
      + routeStyles
      + '</head><body><div id="app">',
    )

    const entryUrl = getEntryClientUrl(rendererContext)
    const entryScript = isDev
      ? DEV_CLIENT_SCRIPTS
      : `<script type="module" src="${entryUrl}"></script>`

    const htmlStream = new ReadableStream<Uint8Array>({
      async start(controller) {
        try {
          safeEnqueue(controller, encoder.encode(shellHtml))

          if (firstChunk) {
            safeEnqueue(controller, firstChunk)
            const lateStyles = renderRouteStyles(ssrContext, rendererContext)
            if (lateStyles) safeEnqueue(controller, encoder.encode(lateStyles))
            const headChunk = renderSSRHeadSuspenseChunk(head)
            if (headChunk) {
              safeEnqueue(controller, encoder.encode(`<script>${headChunk};document.currentScript.remove()</script>`))
            }
          }

          while (true) {
            const {done, value} = await reader.read()
            if (done) break
            safeEnqueue(controller, value)
            const lateStyles = renderRouteStyles(ssrContext, rendererContext)
            if (lateStyles) safeEnqueue(controller, encoder.encode(lateStyles))
            const headChunk = renderSSRHeadSuspenseChunk(head)
            if (headChunk) {
              safeEnqueue(controller, encoder.encode(`<script>${headChunk};document.currentScript.remove()</script>`))
            }
          }

          const ctx = ssrContext
          await ctx.awaitAll()

          const dataPayload: Record<string, unknown> = {}
          if (Object.keys(ctx.payload).length > 0) {
            dataPayload.data = ctx.payload
          }
          if (ssrContext.error) {
            const serializedError = serializeError(ssrContext.error)
            if (serializedError) {
              dataPayload.error = serializedError
            }
          }
          if (ssrContext.veerApp?.state && Object.keys(ssrContext.veerApp.state).length > 0) {
            dataPayload.state = Object.fromEntries(
                Object.entries(ssrContext.veerApp.state).map(([k, ref]) => [k, ref.value])
            )
          }
          if (Object.keys(dataPayload).length > 0) {
            const dataScript = serializePayload(dataPayload)
            safeEnqueue(controller, encoder.encode(
                `<script type="application/json" id="__VEER_DATA__" data-ssr="true">${dataScript}</script>`,
            ))
          }
          safeEnqueue(controller, encoder.encode(`<script>window.__VEER__=${configScript};</script>`))

          safeEnqueue(controller, encoder.encode(`${entryScript}${HTML_CLOSE}`))

          if (controller.desiredSize !== null) {
            controller.close()
          }
        } catch (error) {
          console.error('[veer] stream error', error)
          try {
            const message = error instanceof Error ? error.message : String(error)
            safeEnqueue(controller, encoder.encode(
              `<script>document.body.innerHTML='<div style="font-family:sans-serif;padding:2rem">'`
              + `+ '<h1>500 — Error rendering page</h1><p>' + ${JSON.stringify(message)} + '</p></div>'</script>${HTML_CLOSE}`,
            ))
            if (controller.desiredSize !== null) {
              controller.close()
            }
          } catch {
            if (controller.desiredSize !== null) {
              controller.error(error)
            }
          }
        } finally {
          reader.releaseLock()
        }
      },
      cancel(reason) {
        reader.cancel(reason).catch(() => {
        })
      },
    })

    const statusCode = ssrContext.error?.status || 200

    return new Response(htmlStream, {
      status: statusCode,
      headers: {
        'Content-Type': 'text/html',
        'Transfer-Encoding': 'chunked',
      },
    })
  } catch (error) {
    console.error('[veer] render error', error)
    if (ssrContext.error) {
      return renderErrorResponse(
        ssrContext.error.status || 500,
        ssrContext.error.statusText || ssrContext.error.message,
      )
    }
    ssrContext.error = createError(error instanceof Error ? error : new Error(String(error)))
    const errorApp = await createApp(ssrContext)
    return renderApp(request, ssrContext, errorApp, manifest, createApp, isDev, configScript, updateManifest)
  }
}

export function createHandler(runtimeConfigInput: RuntimeConfig) {
  return async function handler(request: Request): Promise<Response> {
    const isDev = process.env.VEER_DEV === 'true'

    const runtimeConfig = loadRuntimeConfig(runtimeConfigInput)
    const configScript = JSON.stringify({runtimeConfig: getPublicRuntimeConfig(runtimeConfig)})

    const ssrContext: VeerSSRContext = {
      url: request.url,
      request,
      modules: new Set<string>(),
      payload: {},
      pending: new Map<string, Promise<unknown>>(),
      runtimeConfig,
      async awaitAll() {
        if (ssrContext.pending.size === 0) return
        await Promise.allSettled(ssrContext.pending.values())
      }
    } as unknown as VeerSSRContext

    try {
      if (isDev) {
        const options = loadOptions()
        if (!options) {
          return new Response(
            `[veer] Could not read ${SOCKET_STATE_FILE}; the vite-node plugin is missing or failed to start.`,
            {status: 500},
          )
        }

        const {app, manifest, createApp, client} = await loadAppAndManifestDev(options, ssrContext)
        try {
          ;(globalThis as { __VEER_SSR_CONTEXT__?: VeerSSRContext }).__VEER_SSR_CONTEXT__ = ssrContext
          try {
            return await renderApp(request, ssrContext, app, manifest, createApp, true, configScript, async () => (await client.manifest() as RendererManifest | null) ?? null)
          } finally {
            delete (globalThis as { __VEER_SSR_CONTEXT__?: VeerSSRContext }).__VEER_SSR_CONTEXT__
          }
        } finally {
          await client.close()
        }
      }

      const {app, manifest, createApp} = await loadAppAndManifestProd(ssrContext)
      ;(globalThis as { __VEER_SSR_CONTEXT__?: VeerSSRContext }).__VEER_SSR_CONTEXT__ = ssrContext
      try {
        return await renderApp(request, ssrContext, app, manifest, createApp, false, configScript)
      } finally {
        delete (globalThis as { __VEER_SSR_CONTEXT__?: VeerSSRContext }).__VEER_SSR_CONTEXT__
      }
    } catch (error) {
      console.error('[veer] handler error', error)
      return renderErrorResponse(500, error instanceof Error ? error.message : String(error))
    }
  }
}

export default createHandler({public: {}})