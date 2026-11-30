import { stripVTControlCharacters } from 'node:util'
import { describe, expect, it } from 'vitest'
import { formatJsonLine, formatPrettyLine } from '../../lib/server/log-format'

const time = new Date('2026-11-29T22:45:00.000Z')

describe('formatJsonLine', () => {
  it('writes the event as one JSON line with the fields at the top level', () => {
    const line = formatJsonLine({
      level: 'info',
      msg: 'order created',
      fields: { orderId: 'ord_123' },
      time,
    })

    expect(line).toBe(
      '{"level":"info","msg":"order created","orderId":"ord_123","time":"2026-11-29T22:45:00.000Z"}',
    )
  })

  it('keeps its own level, msg and time when a field uses those names', () => {
    const line = formatJsonLine({
      level: 'info',
      msg: 'order created',
      fields: { level: 'error', msg: 'spoofed', time: 'yesterday' },
      time,
    })

    expect(JSON.parse(line)).toEqual({
      level: 'info',
      msg: 'order created',
      time: '2026-11-29T22:45:00.000Z',
    })
  })

  it('writes an Error field with its name, message and stack', () => {
    const err = new TypeError('card declined')
    const line = formatJsonLine({ level: 'error', msg: 'payment failed', fields: { err }, time })

    expect(JSON.parse(line).err).toEqual({
      name: 'TypeError',
      message: 'card declined',
      stack: err.stack,
    })
  })

  it('writes an Error nested inside a field the same way', () => {
    const err = new Error('timeout')
    const line = formatJsonLine({
      level: 'error',
      msg: 'payment failed',
      fields: { payment: { err } },
      time,
    })

    expect(JSON.parse(line).payment.err).toEqual({
      name: 'Error',
      message: 'timeout',
      stack: err.stack,
    })
  })
})

describe('formatPrettyLine', () => {
  it('writes a readable line with the level, message and fields', () => {
    const line = stripVTControlCharacters(
      formatPrettyLine({
        level: 'info',
        msg: 'order created',
        fields: { orderId: 'ord_123' },
        time,
      }),
    )

    expect(line).toContain('INFO')
    expect(line).toContain('order created')
    expect(line).toContain('orderId: \'ord_123\'')
  })

  it('ends at the message when there are no fields', () => {
    const line = stripVTControlCharacters(
      formatPrettyLine({ level: 'warn', msg: 'cache miss', fields: {}, time }),
    )

    expect(line.endsWith('WARN  cache miss')).toBe(true)
  })
})
