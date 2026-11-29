import { definePlugin } from 'nitro'
import { getRequestURL } from 'nitro/h3'
import type { HTTPEvent, H3Event } from 'nitro/h3'
import { isSilent } from '../utils/logger'
import type { LogLevel } from './log-format'
import { logger, logWithPrettyFormat } from './logger'
import { formatRequestLine, type RequestKind, type RequestLogFields } from './request-log-format'
import { isVeerError } from '../runtime/error'

function methodOf(event: HTTPEvent): string {
  return (event.req.method ?? 'GET').toUpperCase()
}

type VeerH3Event = H3Event & {
  context: H3Event['context'] & {
    __veerStartedAt?: number
  }
}

const ASSET_RE =
  /\.(?:css|js|mjs|map|png|jpe?g|gif|svg|webp|avif|woff2?|ico|json|xml|txt|mp4|webm|ogg|wav|mp3|pdf|zip)(?:\?.*)?$/i

function classify(
  url: string,
  contentType: string | null,
  status: number,
): RequestKind {
  if (status >= 500) return 'error'
  if (ASSET_RE.test(url)) return 'asset'
  const apiPrefix = process.env.VEER_API_PREFIX || '/api'
  if (
    url === apiPrefix
    || url.startsWith(apiPrefix + '/')
    || url.startsWith('/_')
  ) {
    return 'api'
  }
  if (contentType && contentType.includes('text/html')) return 'page'
  return 'api'
}

function fullPath(event: HTTPEvent): string {
  const u = getRequestURL(event)
  return u.pathname + u.search
}

function levelForStatus(status: number): LogLevel {
  if (status >= 500) return 'error'
  if (status >= 400) return 'warn'
  return 'info'
}

function writeRequestLog(request: RequestLogFields): void {
  if (isSilent()) return
  logWithPrettyFormat(levelForStatus(request.status), 'request', { ...request }, formatRequestLine(request))
}

export default definePlugin((nitroApp) => {
  nitroApp.hooks.hook('request', (event: HTTPEvent) => {
    ;(event as VeerH3Event).context.__veerStartedAt = performance.now()
  })

  nitroApp.hooks.hook('response', (res: Response, event: HTTPEvent) => {
    const h3Event = event as VeerH3Event
    const startedAt = h3Event.context.__veerStartedAt
    if (typeof startedAt !== 'number') return

    const durationMs = Math.round(performance.now() - startedAt)
    const url = fullPath(event)
    const method = methodOf(event)
    const status = res.status
    const contentType = res.headers.get('content-type')
    const kind = classify(url, contentType, status)
    writeRequestLog({ method, path: url, status, durationMs, kind })
  })

  nitroApp.hooks.hook('error', (error, ctx) => {
    const event = ctx.event as H3Event | undefined
    if (!event) return

    const status = isVeerError(error) ? error.status : 500
    if (status < 500) return
    logger.error('request failed', {
      method: methodOf(event),
      path: fullPath(event),
      status,
      err: error,
    })
  })
})
