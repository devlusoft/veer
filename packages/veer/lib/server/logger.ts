import { isLevelEnabled, resolveLogConfig, type LogConfig, type LogOutput } from './log-config'
import {
  formatJsonLine,
  formatPrettyLine,
  LOG_LEVELS,
  type LogEvent,
  type LogFields,
  type LogLevel,
} from './log-format'

const UNSERIALIZABLE_FIELDS = 'fields could not be serialized'

function toJsonLine(event: LogEvent): string {
  try {
    return formatJsonLine(event)
  } catch {
    return formatJsonLine({ ...event, fields: { logError: UNSERIALIZABLE_FIELDS } })
  }
}

let unknownLevelReported = false

export type PrettyFormatter = (event: LogEvent) => string

function formatLine(
  event: LogEvent,
  output: Exclude<LogOutput, 'silent'>,
  formatPretty: PrettyFormatter,
): string {
  return output === 'json' ? toJsonLine(event) : formatPretty(event)
}

function write(
  config: LogConfig,
  level: LogLevel,
  msg: string,
  fields: LogFields,
  formatPretty: PrettyFormatter,
): void {
  if (config.output === 'silent' || !isLevelEnabled(level, config.minLevel)) return
  const event: LogEvent = { level, msg, fields, time: new Date() }
  process.stdout.write(`${formatLine(event, config.output, formatPretty)}\n`)
}

function reportUnknownLevel(config: LogConfig): void {
  if (config.unknownLevel === undefined || unknownLevelReported) return
  unknownLevelReported = true
  write(
    config,
    'warn',
    'unknown VEER_LOG_LEVEL, using info',
    { value: config.unknownLevel, allowed: LOG_LEVELS },
    formatPrettyLine,
  )
}

export function logWithPrettyFormat(
  level: LogLevel,
  msg: string,
  fields: LogFields,
  formatPretty: PrettyFormatter,
): void {
  const config = resolveLogConfig(process.env)
  reportUnknownLevel(config)
  write(config, level, msg, fields, formatPretty)
}

function log(level: LogLevel, msg: string, fields: LogFields = {}): void {
  logWithPrettyFormat(level, msg, fields, formatPrettyLine)
}

export interface Logger {
  debug(msg: string, fields?: LogFields): void

  info(msg: string, fields?: LogFields): void

  warn(msg: string, fields?: LogFields): void

  error(msg: string, fields?: LogFields): void
}

export const logger: Logger = {
  debug: (msg, fields) => log('debug', msg, fields),
  info: (msg, fields) => log('info', msg, fields),
  warn: (msg, fields) => log('warn', msg, fields),
  error: (msg, fields) => log('error', msg, fields),
}
