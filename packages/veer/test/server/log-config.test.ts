import { describe, expect, it } from 'vitest'
import { resolveLogConfig } from '../../lib/server/log-config'

describe('resolveLogConfig', () => {
  it('writes JSON in production', () => {
    expect(resolveLogConfig({ NODE_ENV: 'production' }).output).toBe('json')
  })

  it('writes readable lines outside production', () => {
    expect(resolveLogConfig({}).output).toBe('pretty')
    expect(resolveLogConfig({ NODE_ENV: 'development' }).output).toBe('pretty')
  })

  it('goes silent with VEER_SILENT=true, even in production', () => {
    expect(resolveLogConfig({ VEER_SILENT: 'true', NODE_ENV: 'production' }).output).toBe('silent')
  })

  it('keeps writing with CI=true', () => {
    expect(resolveLogConfig({ CI: 'true' }).output).toBe('pretty')
  })

  it('uses info as the minimum level by default', () => {
    expect(resolveLogConfig({})).toEqual({ output: 'pretty', minLevel: 'info' })
  })

  it('uses the level from VEER_LOG_LEVEL', () => {
    expect(resolveLogConfig({ VEER_LOG_LEVEL: 'warn' }).minLevel).toBe('warn')
  })

  it('falls back to info and reports an unknown VEER_LOG_LEVEL', () => {
    expect(resolveLogConfig({ VEER_LOG_LEVEL: 'verbose' })).toEqual({
      output: 'pretty',
      minLevel: 'info',
      unknownLevel: 'verbose',
    })
  })
})
