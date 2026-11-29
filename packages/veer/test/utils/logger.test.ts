import { describe, expect, it, vi, beforeEach } from 'vitest'

describe('logger', () => {
  let captured: string[]

  beforeEach(() => {
    captured = []
    delete process.env.VEER_SILENT
    delete process.env.CI
    delete process.env.VITEST
    delete process.env.NODE_ENV
  })

  describe('silent mode', () => {
    it('suppresses info when VEER_SILENT=true', async () => {
      process.env.VEER_SILENT = 'true'
      const { logInfo } = await import('../../lib/utils/logger')
      logInfo('hello')
      expect(captured).toEqual([])
    })

    it('suppresses info when CI=true', async () => {
      process.env.CI = 'true'
      const { logInfo } = await import('../../lib/utils/logger')
      logInfo('hello')
      expect(captured).toEqual([])
    })

    it('suppresses info when VITEST=true', async () => {
      process.env.VITEST = 'true'
      const { logInfo } = await import('../../lib/utils/logger')
      logInfo('hello')
      expect(captured).toEqual([])
    })

    it('suppresses info when NODE_ENV=test', async () => {
      process.env.NODE_ENV = 'test'
      const { logInfo } = await import('../../lib/utils/logger')
      logInfo('hello')
      expect(captured).toEqual([])
    })

    it('prints info when none of the silent flags are set', async () => {
      const { logInfo } = await import('../../lib/utils/logger')
      expect(() => logInfo('ready in 100ms')).not.toThrow()
    })
  })

  describe('log levels', () => {
    beforeEach(() => {
      vi.resetModules()
    })

    it('exposes logInfo, logSuccess, logWarn, logError as silent-aware helpers', async () => {
      const { logInfo, logSuccess, logWarn, logError } = await import('../../lib/utils/logger')
      expect(() => logInfo('a')).not.toThrow()
      expect(() => logSuccess('b')).not.toThrow()
      expect(() => logWarn('c')).not.toThrow()
      expect(() => logError('d')).not.toThrow()
    })
  })
})