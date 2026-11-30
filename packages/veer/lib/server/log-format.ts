import { inspect, styleText } from 'node:util'

export const LOG_LEVELS = ['debug', 'info', 'warn', 'error'] as const

export type LogLevel = (typeof LOG_LEVELS)[number]

export type LogFields = Record<string, unknown>

export interface LogEvent {
  level: LogLevel
  msg: string
  fields: LogFields
  time: Date
}

const RESERVED_KEYS = new Set(['level', 'msg', 'time'])

function serializeError(_key: string, value: unknown): unknown {
  if (value instanceof Error) {
    return { name: value.name, message: value.message, stack: value.stack }
  }
  return value
}

export function formatJsonLine(event: LogEvent): string {
  const record: Record<string, unknown> = { level: event.level, msg: event.msg }
  for (const [key, value] of Object.entries(event.fields)) {
    if (!RESERVED_KEYS.has(key)) record[key] = value
  }
  record.time = event.time.toISOString()
  return JSON.stringify(record, serializeError)
}

const LEVEL_STYLES = {
  debug: 'gray',
  info: 'cyan',
  warn: 'yellow',
  error: 'red',
} as const satisfies Record<LogLevel, Parameters<typeof styleText>[0]>

function formatClock(time: Date): string {
  return time.toLocaleTimeString('en-GB', { hour12: false })
}

function formatFields(fields: LogFields): string {
  if (Object.keys(fields).length === 0) return ''
  return ` ${inspect(fields, { breakLength: Infinity })}`
}

export function formatPrettyLine(event: LogEvent): string {
  const level = styleText(LEVEL_STYLES[event.level], event.level.toUpperCase().padEnd(5))
  const prefix = styleText('gray', `[veer] ${formatClock(event.time)}`)
  return `${prefix} ${level} ${event.msg}${formatFields(event.fields)}`
}
