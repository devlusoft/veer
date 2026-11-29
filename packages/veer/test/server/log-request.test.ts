import { stripVTControlCharacters } from 'node:util'
import { VeerError } from '../../lib/runtime/error'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'

describe('nitro-log-request plugin', () => {
  let logged: string[]
  let savedEnv: Record<string, string | undefined>

  beforeEach(() => {
    logged = []
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => {
      logged.push(String(chunk))
      return true
    })
    
    savedEnv = {
      VEER_SILENT: process.env.VEER_SILENT,
      CI: process.env.CI,
      VITEST: process.env.VITEST,
      NODE_ENV: process.env.NODE_ENV,
      VEER_API_PREFIX: process.env.VEER_API_PREFIX,
      VEER_LOG_LEVEL: process.env.VEER_LOG_LEVEL,
    }
    delete process.env.VEER_SILENT
    delete process.env.CI
    delete process.env.VITEST
    delete process.env.NODE_ENV
    delete process.env.VEER_API_PREFIX
    delete process.env.VEER_LOG_LEVEL

  })

  afterEach(() => {
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    vi.restoreAllMocks()
  })

  async function loadPlugin() {
    return (await import('../../lib/server/nitro-log-request')).default
  }

  function makeHooks() {
    const hooks: Record<string, ((...args: unknown[]) => void)[]> = {}
    return {
      hooks: {
        hook(name: string, fn: (...args: unknown[]) => void) {
          ;(hooks[name] ||= []).push(fn)
        },
      },
      fire(name: string, ...args: unknown[]) {
        for (const fn of hooks[name] ?? []) fn(...args)
      },
      callCount(name: string) {
        return (hooks[name] ?? []).length
      },
    }
  }

  function makeEvent(
    path = '/',
    method = 'GET',
    startedAt?: number,
  ) {
    const url = new URL(path, 'http://localhost')
    const event: Record<string, unknown> = {
      path,
      method,
      url,
      req: { method, url: url.href, headers: new Headers() },
      context: { __veerStartedAt: startedAt },
    }
    return event
  }

  it('registers request, response, and error hooks', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])
    expect(nitroApp.callCount('request')).toBe(1)
    expect(nitroApp.callCount('response')).toBe(1)
    expect(nitroApp.callCount('error')).toBe(1)
  })

  it('logs a successful page render with label "page"', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    const event = makeEvent('/users/42', 'GET', 0)
    ;(event.context as { __veerStartedAt?: number }).__veerStartedAt =
      performance.now() - 25

    nitroApp.fire(
      'response',
      new Response('<html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
      event,
    )

    expect(logged).toHaveLength(1)
    const line = logged[0]!
    expect(line).toContain('GET')
    expect(line).toContain('/users/42')
    expect(line).toContain('200')
    expect(line).toMatch(/\d+ms/)
    expect(line).toContain('page')
  })

  it('classifies api routes', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('{"ok":true}', {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
      makeEvent('/api/orders', 'POST', 0),
    )

    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain('POST')
    expect(logged[0]).toContain('/api/orders')
    expect(logged[0]).toContain('201')
    expect(logged[0]).toContain('api')
  })

  it('classifies static assets', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('js', {
        status: 200,
        headers: { 'content-type': 'application/javascript' },
      }),
      makeEvent('/_veer/entry.js', 'GET', 0),
    )

    expect(logged[0]).toContain('asset')
  })

  it('labels 5xx responses as "error"', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('boom', { status: 503 }),
      makeEvent('/api/health', 'GET', 0),
    )

    expect(logged[0]).toContain('503')
    expect(logged[0]).toContain('error')
  })

  it('uppercases the HTTP method', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('', { status: 200 }),
      makeEvent('/api/foo', 'patch', 0),
    )

    expect(logged[0]).toContain('PATCH')
  })

  it('drops the query string from the path', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('<html></html>', {
        status: 200,
        headers: { 'content-type': 'text/html' },
      }),
      makeEvent('/search?q=hello&page=2', 'GET', 0),
    )

    expect(logged[0]).toContain('/search')
    expect(logged[0]).not.toContain('q=hello')
  })

  it('skips logging when request hook did not record a start time', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('', { status: 200 }),
      makeEvent('/x', 'GET', undefined),
    )

    expect(logged).toHaveLength(0)
  })

  it('logs a failed request from the error hook with its error', async () => {
    process.env.NODE_ENV = 'production'
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('error', new Error('boom'), {
      event: makeEvent('/orders', 'POST', 0),
    })

    expect(logged).toHaveLength(1)
    expect(JSON.parse(logged[0]!)).toMatchObject({
      level: 'error',
      msg: 'request failed',
      method: 'POST',
      path: '/orders',
      status: 500,
      err: { name: 'Error', message: 'boom' },
    })
  })

  it('skips error logging when there is no event', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('error', new Error('orphan'), { event: undefined })
    expect(logged).toHaveLength(0)
  })

  it('classifies routes under a custom apiPrefix (VEER_API_PREFIX="/v1")', async () => {
    process.env.VEER_API_PREFIX = '/v1'
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
      makeEvent('/v1/orders', 'GET', 0),
    )

    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain('/v1/orders')
    expect(logged[0]).toContain('api')
  })

  it('still classifies "/api/*" as api when VEER_API_PREFIX is unset (default)', async () => {
    // VEER_API_PREFIX is deleted in beforeEach
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
      makeEvent('/api/orders', 'GET', 0),
    )

    expect(logged).toHaveLength(1)
    expect(logged[0]).toContain('api')
  })

  it('writes the request as a JSON line in production', async () => {
    process.env.NODE_ENV = 'production'
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire(
      'response',
      new Response('{"ok":true}', {
        status: 200,
        headers: { 'content-type': 'application/json' },
      }),
      makeEvent('/api/orders', 'GET', performance.now() - 12),
    )

    expect(logged).toHaveLength(1)
    const record = JSON.parse(logged[0]!)
    expect(record).toMatchObject({
      level: 'info',
      msg: 'request',
      method: 'GET',
      path: '/api/orders',
      status: 200,
      kind: 'api',
    })
    expect(record.durationMs).toEqual(expect.any(Number))
  })

  it.each([
    [404, 'warn'],
    [503, 'error'],
  ])('logs a %i response at %s level', async (status, level) => {
    process.env.NODE_ENV = 'production'
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('response', new Response('', { status }), makeEvent('/api/orders', 'GET', 0))

    expect(JSON.parse(logged[0]!).level).toBe(level)
  })

  it('keeps the colored line in development', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('response', new Response('', { status: 200 }), makeEvent('/api/orders', 'GET', 0))

    expect(logged[0]).not.toBe(stripVTControlCharacters(logged[0]!))
  })

  it.each(['CI', 'VITEST'])('writes no request line with %s=true', async (key) => {
    process.env[key] = 'true'
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('response', new Response('', { status: 200 }), makeEvent('/api/orders', 'GET', 0))

    expect(logged).toHaveLength(0)
  })

  it('still logs a failed request from the error hook with CI=true', async () => {
    process.env.CI = 'true'
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('error', new Error('boom'), { event: makeEvent('/orders', 'POST', 0) })

    expect(logged).toHaveLength(1)
  })

  it('leaves 4xx errors to the request line', async () => {
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('error', new VeerError({ statusCode: 404, statusMessage: 'Not Found' }), {
      event: makeEvent('/orders/missing', 'GET', 0),
    })

    expect(logged).toHaveLength(0)
  })

  it('truncates very long paths in the development line', async () => {
    const longPath = '/' + 'x'.repeat(120)
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('response', new Response('', { status: 200 }), makeEvent(longPath, 'GET', 0))

    expect(logged[0]).toContain('...')
    expect(logged[0]).not.toContain(longPath)
  })

  it('keeps the full path in the production line', async () => {
    process.env.NODE_ENV = 'production'
    const longPath = '/' + 'x'.repeat(120)
    const nitroApp = makeHooks()
    const plugin = await loadPlugin()
    plugin(nitroApp as unknown as Parameters<typeof plugin>[0])

    nitroApp.fire('response', new Response('', { status: 200 }), makeEvent(longPath, 'GET', 0))

    expect(JSON.parse(logged[0]!).path).toBe(longPath)
  })
})
