import * as v from 'valibot'
import { LOG_LEVELS, type LogLevel } from './log-format'

export type LogOutput = 'silent' | 'json' | 'pretty'

export interface LogConfig {
  output: LogOutput
  minLevel: LogLevel
  unknownLevel?: string
}

const DEFAULT_LEVEL: LogLevel = 'info'

const logLevelSchema = v.picklist(LOG_LEVELS)

function resolveOutput(env: NodeJS.ProcessEnv): LogOutput {
  if (env.VEER_SILENT === 'true') return 'silent'
  return env.NODE_ENV === 'production' ? 'json' : 'pretty'
}

export function resolveLogConfig(env: NodeJS.ProcessEnv): LogConfig {
  const output = resolveOutput(env)
  const raw = env.VEER_LOG_LEVEL
  if (raw === undefined || raw === '') return { output, minLevel: DEFAULT_LEVEL }
  if (v.is(logLevelSchema, raw)) return { output, minLevel: raw }
  return { output, minLevel: DEFAULT_LEVEL, unknownLevel: raw }
}

export function isLevelEnabled(level: LogLevel, minLevel: LogLevel): boolean {
  return LOG_LEVELS.indexOf(level) >= LOG_LEVELS.indexOf(minLevel)
}
