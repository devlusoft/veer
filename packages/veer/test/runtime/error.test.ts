import { describe, expect, it, vi } from 'vitest'
import { createError, isVeerError, serializeError, VeerError } from '../../lib/runtime/error'
import { HTTPError } from 'nitro/h3'

describe('error helpers', () => {
  it('createError builds a VeerError from payload', () => {
    const err = createError({ statusCode: 404, statusMessage: 'Not Found' })
    expect(err).toBeInstanceOf(VeerError)
    expect(err.status).toBe(404)
    expect(err.statusText).toBe('Not Found')
  })

  it('createError wraps a string', () => {
    const err = createError('Something broke')
    expect(err.status).toBe(500)
    expect(err.message).toBe('Something broke')
  })

  it('createError wraps a plain Error', () => {
    const original = new Error('boom')
    const err = createError(original)
    expect(err.status).toBe(500)
    expect(err.message).toBe('boom')
  })

  it('createError returns the same VeerError instance', () => {
    const existing = new VeerError({ statusCode: 403 })
    expect(createError(existing)).toBe(existing)
  })

  it('isVeerError identifies VeerError instances', () => {
    expect(isVeerError(new VeerError())).toBe(true)
    expect(isVeerError(new Error())).toBe(false)
    expect(isVeerError('error')).toBe(false)
  })

  it('isVeerError recognizes a VeerError from another copy of the runtime', async () => {
    vi.resetModules()
    const otherCopy = await import('../../lib/runtime/error')
    const foreign = new otherCopy.VeerError({ statusCode: 404, statusMessage: 'Page not found' })

    expect(foreign).not.toBeInstanceOf(VeerError)
    expect(isVeerError(foreign)).toBe(true)
    expect(serializeError(foreign)).toMatchObject({ statusCode: 404, statusMessage: 'Page not found' })
  })

  it('serializeError keeps message and data of an error raised on purpose', () => {
    const err = createError({
      statusCode: 500,
      statusMessage: 'Server Error',
      message: 'Payment provider rejected the order',
      data: { orderId: 7 },
    })

    expect(serializeError(err)).toEqual({
      statusCode: 500,
      statusMessage: 'Server Error',
      message: 'Payment provider rejected the order',
      data: { orderId: 7 },
    })
  })

  it('serializeError hides the details of an unexpected error', () => {
    const err = createError(new Error('connect ECONNREFUSED 10.0.0.5:5432'))

    expect(serializeError(err)).toStrictEqual({ statusCode: 500, statusMessage: 'Internal Server Error' })
  })

  it('serializeError hides the details of an error h3 marked as unhandled', () => {
    const err = createError(new HTTPError({ status: 500, message: 'db pool exhausted', data: { host: 'db-1' }, unhandled: true }))

    expect(serializeError(err)).toStrictEqual({ statusCode: 500, statusMessage: err.statusText })
  })

  it('serializeError ignores errors without the veer brand', () => {
    expect(serializeError(new Error('boom'))).toBeNull()
  })
})
