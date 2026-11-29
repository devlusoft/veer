import type { PrettyFormatter } from './logger'

export type RequestKind = 'page' | 'api' | 'asset' | 'error'

export interface RequestLogFields {
  method: string
  path: string
  status: number
  durationMs: number
  kind: RequestKind
}

const RESET = '\x1b[0m'

const COLORS = {
  amber: (s: string) => `\x1b[38;2;255;185;40m${s}${RESET}`,
  signal: (s: string) => `\x1b[38;2;255;80;60m${s}${RESET}`,
  forest: (s: string) => `\x1b[38;2;80;200;140m${s}${RESET}`,
  mist: (s: string) => `\x1b[38;2;150;150;165m${s}${RESET}`,
  azure: (s: string) => `\x1b[38;2;60;160;255m${s}${RESET}`,
}

function methodColor(method: string): (s: string) => string {
  switch (method) {
    case 'GET':
      return COLORS.azure
    case 'POST':
    case 'PUT':
    case 'PATCH':
      return COLORS.amber
    case 'DELETE':
      return COLORS.signal
    default:
      return COLORS.mist
  }
}

function statusColor(status: number): (s: string) => string {
  if (status >= 500) return COLORS.signal
  if (status >= 400) return COLORS.amber
  if (status >= 300) return COLORS.azure
  if (status >= 200) return COLORS.forest
  return COLORS.mist
}

function durationColor(ms: number): (s: string) => string {
  if (ms > 1000) return COLORS.signal
  if (ms > 300) return COLORS.amber
  return COLORS.mist
}

function truncate(s: string, max = 60): string {
  if (s.length <= max) return s
  return `${s.slice(0, max - 3)}...`
}

function formatClock(time: Date): string {
  return time.toLocaleTimeString('en-GB', { hour12: false })
}

export function formatRequestLine(request: RequestLogFields): PrettyFormatter {
  return (event) => {
    const method = methodColor(request.method)(request.method.padEnd(6))
    const path = truncate(request.path).padEnd(60)
    const status = statusColor(request.status)(String(request.status).padStart(3))
    const duration = durationColor(request.durationMs)(`${request.durationMs}ms`.padStart(5))
    const kind = COLORS.mist(` (${request.kind})`)
    return `${COLORS.mist('[veer]')} ${COLORS.mist(formatClock(event.time))} ${COLORS.amber('▸')} ${method} ${path} ${status}  ${duration}${kind}`
  }
}
