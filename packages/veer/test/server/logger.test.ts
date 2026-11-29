import { stripVTControlCharacters } from 'node:util'
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest'

const ENV_KEYS = ['NODE_ENV', 'VEER_SILENT', 'VEER_LOG_LEVEL', 'CI'] as const
const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/

describe('logger', () => {
  let savedEnv: Record<string, string | undefined>
  let stdoutWrite: MockInstance<typeof process.stdout.write>

  beforeEach(() => {
    savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]))
    for (const key of ENV_KEYS) delete process.env[key]
    stdoutWrite = vi.spyOn(process.stdout, 'write').mockImplementation(() => true)
  })

  afterEach(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    vi.restoreAllMocks()
  })

  async function loadLogger() {
    vi.resetModules()
    return (await import('../../lib/server/logger')).logger
  }

  function writtenLines(): string[] {
    return stdoutWrite.mock.calls.map(([chunk]) => String(chunk).trimEnd())
  }

  it('writes one JSON line in production', async () => {
    process.env.NODE_ENV = 'production'
    const logger = await loadLogger()

    logger.info('order created', { orderId: 'ord_123' })

    const [line] = writtenLines()
    expect(line).toBe(stripVTControlCharacters(line!))
    const record = JSON.parse(line!)
    expect(record).toMatchObject({ level: 'info', msg: 'order created', orderId: 'ord_123' })
    expect(record.time).toMatch(ISO_UTC)
  })

  it('writes a readable line in development', async () => {
    process.env.NODE_ENV = 'development'
    const logger = await loadLogger()

    logger.info('order created', { orderId: 'ord_123' })

    const line = stripVTControlCharacters(writtenLines()[0]!)
    expect(line).toContain('order created')
    expect(line).toContain('orderId: \'ord_123\'')
  })

  it('skips levels below VEER_LOG_LEVEL', async () => {
    process.env.VEER_LOG_LEVEL = 'warn'
    const logger = await loadLogger()

    logger.debug('cache lookup')
    logger.info('order created')
    logger.warn('stock low')

    const lines = writtenLines()
    expect(lines).toHaveLength(1)
    expect(lines[0]).toContain('stock low')
  })

  it('falls back to info and warns once about an unknown VEER_LOG_LEVEL', async () => {
    process.env.NODE_ENV = 'production'
    process.env.VEER_LOG_LEVEL = 'verbose'
    const logger = await loadLogger()

    logger.debug('cache lookup')
    logger.info('order created')
    logger.info('order paid')

    const records = writtenLines().map((line) => JSON.parse(line))
    expect(records.map((record) => record.msg)).toEqual([
      'unknown VEER_LOG_LEVEL, using info',
      'order created',
      'order paid',
    ])
    expect(records[0]).toMatchObject({ level: 'warn', value: 'verbose' })
  })

  it('keeps writing errors with CI=true', async () => {
    process.env.CI = 'true'
    const logger = await loadLogger()

    logger.error('payment failed')

    expect(writtenLines()).toHaveLength(1)
  })

  it('writes nothing with VEER_SILENT=true', async () => {
    process.env.VEER_SILENT = 'true'
    const logger = await loadLogger()

    logger.error('payment failed')

    expect(writtenLines()).toHaveLength(0)
  })

  it('still writes the event when its fields cannot be serialized', async () => {
    process.env.NODE_ENV = 'production'
    const logger = await loadLogger()
    const order: Record<string, unknown> = { id: 'ord_123' }
    order.self = order

    expect(() => logger.error('payment failed', { order })).not.toThrow()

    const record = JSON.parse(writtenLines()[0]!)
    expect(record).toMatchObject({
      level: 'error',
      msg: 'payment failed',
      logError: 'fields could not be serialized',
    })
    expect(record).not.toHaveProperty('order')
  })
})
