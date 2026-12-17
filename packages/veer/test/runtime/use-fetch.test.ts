import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, defineComponent, effectScope, nextTick, ref } from 'vue'

import { useFetch } from '../../lib'
import { createVeerApp, createVeerState, provideBaseURL } from '../../lib'
import { resetBaseURLCache } from '../../lib'
import { runWithSSRContext } from '../../lib/server/request-context'
import type { VeerSSRContext } from '../../lib/types/ssr-context'
import { setHydratedPayload } from '../../lib'

let fetchMock: ReturnType<typeof vi.fn>

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers)
  if (!headers.has('content-type')) headers.set('content-type', 'application/json')
  return new Response(JSON.stringify(body), { ...init, headers })
}

function mockResponseOnce(response: Response): void {
  fetchMock.mockResolvedValueOnce(response.clone())
}

function setupServerContext(
  opts: { withRequest?: boolean; requestUrl?: string; requestHeaders?: HeadersInit } = {},
) {
  const app = createSSRApp(defineComponent({ render: () => null }))
  const ssrContext: VeerSSRContext = {
    url: '/',
    modules: new Set<string>(),
    payload: {},
    pending: new Map(),
    runtimeConfig: { public: {} },
    async awaitAll() {
      if (this.pending.size === 0) return
      await Promise.allSettled(this.pending.values())
    },
  }
  if (opts.withRequest !== false) {
    ssrContext.request = new Request(opts.requestUrl ?? 'http://localhost/', { headers: opts.requestHeaders })
  }
  const veerApp = createVeerApp({
    vueApp: app,
    router: {} as any,
    config: { public: {} },
    ssrContext,
    state: createVeerState(),
  })
  return { app, ctx: ssrContext, veerApp }
}

describe('useFetch', () => {
  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    resetBaseURLCache()
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  describe('return shape', () => {
    beforeEach(() => {
      vi.stubGlobal('window', {})
    })

    it('returns the useAsyncData shape plus statusCode', () => {
      mockResponseOnce(jsonResponse({}))
      const result = useFetch('/api/x')

      expect(result.data).toBeDefined()
      expect(result.pending).toBeDefined()
      expect(result.error).toBeDefined()
      expect(result.status).toBeDefined()
      expect(result.refresh).toBeInstanceOf(Function)
      expect('then' in result).toBe(false)
      expect(result.statusCode).toBeDefined()
      expect(result.statusCode.value).toBeNull()
    })

    it('statusCode starts null before the first fetch resolves', () => {
      fetchMock.mockImplementation(() => new Promise(() => {}))
      const { statusCode } = useFetch('/api/x')
      expect(statusCode.value).toBeNull()
    })
  })

  describe('successful fetch', () => {
    beforeEach(() => {
      vi.stubGlobal('window', {})
    })

    it('populates data and sets statusCode to 200 on success', async () => {
      mockResponseOnce(jsonResponse({ hello: 'world' }))
      const { data, status, statusCode } = useFetch<{ hello: string }>('/api/x')

      await vi.waitFor(() => {
        expect(data.value).toEqual({ hello: 'world' })
        expect(status.value).toBe('success')
        expect(statusCode.value).toBe(200)
      })
    })

    it('respects a custom status code in the response', async () => {
      mockResponseOnce(jsonResponse({ created: true }, { status: 201 }))
      const { data, statusCode } = useFetch<{ created: boolean }>('/api/x', { key: 'create' })

      await vi.waitFor(() => {
        expect(data.value).toEqual({ created: true })
        expect(statusCode.value).toBe(201)
      })
    })
  })

  describe('error handling', () => {
    beforeEach(() => {
      vi.stubGlobal('window', {})
    })

    it('captures statusCode on non-OK response (e.g., 404)', async () => {
      mockResponseOnce(jsonResponse({ message: 'not found' }, { status: 404, statusText: 'Not Found' }))
      const { data, error, statusCode, status } = useFetch('/api/x', { key: 'err' })

      await vi.waitFor(() => {
        expect(status.value).toBe('error')
        expect(error.value).toBeInstanceOf(Error)
        expect(statusCode.value).toBe(404)
      })
      expect(data.value).toBeNull()
    })

    it('statusCode stays null on network failure (no status)', async () => {
      fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      const { error, statusCode, status } = useFetch('/api/x', { key: 'net' })

      await vi.waitFor(() => {
        expect(status.value).toBe('error')
        expect(error.value).toBeInstanceOf(Error)
        expect(statusCode.value).toBeNull()
      })
    })

    it('chains user-provided onResponse with internal statusCode capture', async () => {
      mockResponseOnce(jsonResponse({}, { status: 200 }))
      const seen: number[] = []
      const { statusCode } = useFetch('/api/x', {
        key: 'chain',
        onResponse: ({ response }) => { seen.push(response.status) },
      })

      await vi.waitFor(() => {
        expect(seen).toEqual([200])
        expect(statusCode.value).toBe(200)
      })
    })

    it('chains user-provided onError with internal statusCode capture', async () => {
      mockResponseOnce(jsonResponse({ message: 'oops' }, { status: 500 }))
      const seenStatuses: (number | undefined)[] = []
      const { statusCode } = useFetch('/api/x', {
        key: 'chain-err',
        onError: ({ error }) => { seenStatuses.push(error.status) },
      })

      await vi.waitFor(() => {
        expect(seenStatuses).toEqual([500])
        expect(statusCode.value).toBe(500)
      })
    })
  })

  describe('key handling', () => {
    it('defaults the key to the url string when none provided', async () => {
      const { ctx, app } = setupServerContext()
      mockResponseOnce(jsonResponse({ ok: 1 }))

      await app.runWithContext(async () => {
        useFetch('/api/x')
        await ctx.awaitAll()
        expect(ctx.payload['/api/x']).toEqual({ ok: 1 })
      })
    })

    it('uses options.key when provided (overrides url-as-key default)', async () => {
      const { ctx, app } = setupServerContext()
      mockResponseOnce(jsonResponse({ ok: 1 }))

      await app.runWithContext(async () => {
        useFetch('/api/x', { key: 'custom-key' })
        await ctx.awaitAll()
        expect(ctx.payload['custom-key']).toEqual({ ok: 1 })
        expect(ctx.payload['/api/x']).toBeUndefined()
      })
    })

    it('throws when url is a function and no key is provided', () => {
      expect(() => useFetch(() => '/api/x')).toThrow(
        '[veer] useFetch: `options.key` is required when url is a function',
      )
    })

    it('accepts a function url with an explicit key', async () => {
      const { ctx, app } = setupServerContext()
      mockResponseOnce(jsonResponse({ ok: 1 }))

      await app.runWithContext(async () => {
        useFetch(() => '/api/x', { key: 'fn-key' })
        await ctx.awaitAll()
        expect(ctx.payload['fn-key']).toEqual({ ok: 1 })
      })
    })
  })

  describe('reactivity', () => {
    beforeEach(() => {
      vi.stubGlobal('window', {})
    })

    it('refetches when a reactive url (function form) changes', async () => {
      const urlRef = ref('/api/x')
      mockResponseOnce(jsonResponse({ url: 'x' }))

      const { data } = useFetch<{ url: string }>(() => urlRef.value, { key: 'reactive' })

      await vi.waitFor(() => expect(data.value).toEqual({ url: 'x' }))

      mockResponseOnce(jsonResponse({ url: 'y' }))
      urlRef.value = '/api/y'

      await vi.waitFor(() => expect(data.value).toEqual({ url: 'y' }))
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })

    it('refetches when an explicit watch source changes', async () => {
      const filter = ref('all')
      mockResponseOnce(jsonResponse({ filter: 'all' }))

      const { data } = useFetch<{ filter: string }>('/api/x', {
        key: 'watched',
        watch: [filter],
      })

      await vi.waitFor(() => expect(data.value).toEqual({ filter: 'all' }))

      mockResponseOnce(jsonResponse({ filter: 'active' }))
      filter.value = 'active'

      await vi.waitFor(() => expect(data.value).toEqual({ filter: 'active' }))
      expect(fetchMock).toHaveBeenCalledTimes(2)
    })
  })

  describe('option pass-through', () => {
    it('passes query, headers, and baseURL through to fetch', async () => {
      vi.stubGlobal('window', {})
      mockResponseOnce(jsonResponse({}))
      useFetch('/api/x', {
        key: 'opts',
        query: { q: 'hello' },
        headers: { 'x-custom': 'value' },
        baseURL: 'https://api.example.com',
      })

      await vi.waitFor(() => {
        expect(fetchMock).toHaveBeenCalledTimes(1)
        const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit]
        expect(url).toBe('https://api.example.com/api/x?q=hello')
        expect((options.headers as Headers).get('x-custom')).toBe('value')
      })
    })

    it('applies default() while the handler is pending', async () => {
      vi.stubGlobal('window', {})
      fetchMock.mockImplementation(() => new Promise(() => {}))
      const { data, pending } = useFetch<string>('/api/x', {
        key: 'defaulted',
        default: () => 'placeholder',
      })

      expect(data.value).toBe('placeholder')
      expect(pending.value).toBe(true)
    })

    it('skips the handler when server: false (on server)', async () => {
      const { ctx, app } = setupServerContext()

      await app.runWithContext(async () => {
        useFetch('/api/x', { key: 'client-only', server: false })
        await ctx.awaitAll()

        expect(fetchMock).not.toHaveBeenCalled()
        expect(ctx.payload['client-only']).toBeUndefined()
      })
    })

    it('runs the handler normally when server is not specified', async () => {
      const { ctx, app } = setupServerContext()
      mockResponseOnce(jsonResponse({ ok: 1 }))

      await app.runWithContext(async () => {
        useFetch('/api/x', { key: 'server-ok' })
        await ctx.awaitAll()
        expect(fetchMock).toHaveBeenCalledTimes(1)
        expect(ctx.payload['server-ok']).toEqual({ ok: 1 })
      })
    })
  })

  describe('client-side hydration', () => {
    beforeEach(() => {
      vi.stubGlobal('window', {})
    })

    it('seeds data from the hydrated payload and skips the fetch', async () => {
      setHydratedPayload({ '/api/x': { hydrated: true } })
      const { data, status } = useFetch<{ hydrated: boolean }>('/api/x')

      await nextTick()
      expect(data.value).toEqual({ hydrated: true })
      expect(status.value).toBe('success')
      expect(fetchMock).not.toHaveBeenCalled()
    })
  })

  describe('remount', () => {
    beforeEach(() => {
      vi.stubGlobal('window', {})
      setHydratedPayload({})
    })

    it('fetches the current url when a consumer with a fixed key mounts again', async () => {
      const app = createSSRApp(defineComponent({ render: () => null }))
      createVeerApp({
        vueApp: app,
        router: {} as any,
        config: { public: {} },
        ssrContext: undefined as unknown as VeerSSRContext,
        state: createVeerState(),
      })
      fetchMock.mockImplementation(async (input: unknown) =>
        jsonResponse({ url: input instanceof Request ? input.url : String(input) }))
      const id = ref(1)
      const url = () => `/api/products/${id.value}`

      const first = effectScope()
      app.runWithContext(() => first.run(() => useFetch(url, { key: 'product' })))
      await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
      first.stop()

      id.value = 2
      const second = effectScope()
      let result!: ReturnType<typeof useFetch<{ url: string }>>
      app.runWithContext(() => second.run(() => {
        result = useFetch<{ url: string }>(url, { key: 'product' })
      }))

      await vi.waitFor(() => expect(result.data.value?.url).toContain('/api/products/2'))
      expect(fetchMock).toHaveBeenCalledTimes(2)
      second.stop()
    })
  })

  describe('baseURL resolution (per-request)', () => {
    it('uses the URL provided via provideBaseURL when no explicit baseURL is given', async () => {
      const { ctx, app: serverApp } = setupServerContext({ withRequest: false })
      provideBaseURL(serverApp, 'https://myapp.example.com')

      mockResponseOnce(jsonResponse({ ok: true }))
      await serverApp.runWithContext(async () => {
        useFetch('/api/me', { key: 'b1' })
        await ctx.awaitAll()
      })

      const [url] = fetchMock.mock.calls[0] as [string]
      expect(url).toBe('https://myapp.example.com/api/me')
    })

    it('falls back to VEER_BASE_URL env when no provideBaseURL is set', async () => {
      const saved = process.env.VEER_BASE_URL
      process.env.VEER_BASE_URL = 'http://localhost:4000'
      try {
        const { ctx, app: serverApp } = setupServerContext({ withRequest: false })

        mockResponseOnce(jsonResponse({ ok: true }))
        await serverApp.runWithContext(async () => {
          useFetch('/api/me', { key: 'b2' })
          await ctx.awaitAll()
        })

        const [url] = fetchMock.mock.calls[0] as [string]
        expect(url).toBe('http://localhost:4000/api/me')
      } finally {
        if (saved === undefined) delete process.env.VEER_BASE_URL
        else process.env.VEER_BASE_URL = saved
      }
    })

    it('lets options.baseURL override the provided one', async () => {
      const { ctx, app: serverApp } = setupServerContext({ withRequest: false })
      provideBaseURL(serverApp, 'https://myapp.example.com')

      mockResponseOnce(jsonResponse({ ok: true }))
      await serverApp.runWithContext(async () => {
        useFetch('/api/me', { key: 'b3', baseURL: 'https://override.example.com' })
        await ctx.awaitAll()
      })

      const [url] = fetchMock.mock.calls[0] as [string]
      expect(url).toBe('https://override.example.com/api/me')
    })
  })

  describe('forwarded request headers', () => {
    const requestHeaders = { cookie: 'session=lucia', authorization: 'Bearer token-lucia' }

    function outgoingHeaders(call: number): Headers {
      const [, init] = fetchMock.mock.calls[call] as [string, RequestInit]
      return new Headers(init.headers)
    }

    it('sends the cookie and authorization of its own request', async () => {
      const { ctx, app } = setupServerContext({ requestHeaders })
      mockResponseOnce(jsonResponse({ ok: true }))

      await app.runWithContext(async () => {
        useFetch('/api/me', { key: 'own-session' })
        await ctx.awaitAll()
      })

      expect(outgoingHeaders(0).get('cookie')).toBe('session=lucia')
      expect(outgoingHeaders(0).get('authorization')).toBe('Bearer token-lucia')
    })

    it('lets explicit headers win over the forwarded ones', async () => {
      const { ctx, app } = setupServerContext({ requestHeaders })
      mockResponseOnce(jsonResponse({ ok: true }))

      await app.runWithContext(async () => {
        useFetch('/api/me', { key: 'explicit-cookie', headers: { cookie: 'session=service' } })
        await ctx.awaitAll()
      })

      expect(outgoingHeaders(0).get('cookie')).toBe('session=service')
      expect(outgoingHeaders(0).get('authorization')).toBe('Bearer token-lucia')
    })

    it('does not send the credentials when the baseURL points to another host', async () => {
      const { ctx, app } = setupServerContext({ requestHeaders })
      mockResponseOnce(jsonResponse({ ok: true }))

      await app.runWithContext(async () => {
        useFetch('/v1/users', { key: 'external-api', baseURL: 'https://coreapi.example.com' })
        await ctx.awaitAll()
      })

      expect(outgoingHeaders(0).get('cookie')).toBeNull()
      expect(outgoingHeaders(0).get('authorization')).toBeNull()
    })

    it('sends the cookie of its own request when the handler retries after an await', async () => {
      const { ctx, app } = setupServerContext({ requestHeaders })
      mockResponseOnce(jsonResponse({}, { status: 500 }))
      mockResponseOnce(jsonResponse({ ok: true }))

      await runWithSSRContext(ctx, () =>
        app.runWithContext(async () => {
          useFetch('/api/me', { key: 'retried', retryCount: 1, retryDelayMs: 5 })
          await ctx.awaitAll()
        }),
      )

      expect(fetchMock).toHaveBeenCalledTimes(2)
      expect(outgoingHeaders(1).get('cookie')).toBe('session=lucia')
      expect(outgoingHeaders(1).get('authorization')).toBe('Bearer token-lucia')
    })
  })
})