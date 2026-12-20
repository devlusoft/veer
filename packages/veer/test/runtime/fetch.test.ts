import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { $fetch as ofetch$fetch, createFetch as ofetchCreateFetch, FetchError, type FetchOptions } from 'ofetch'
import { createSSRApp, defineComponent } from 'vue'
import { provideBaseURL, resetBaseURLCache } from '../../lib/runtime/base-url'
import { $fetch, createFetch, FetchError as VeerFetchError } from '../../lib/runtime/fetch'
import { runWithSSRContext } from '../../lib/server/request-context'
import type { VeerSSRContext } from '../../lib/types/ssr-context'

let fetchMock: ReturnType<typeof vi.fn>

function ssrContextOf(request: Request): VeerSSRContext {
  return { request } as VeerSSRContext
}

function requestWithSession(url: string): Request {
  return new Request(url, { headers: { cookie: 'sid=abc123', authorization: 'Bearer xyz' } })
}

function sentHeaders(): Headers {
  const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
  return new Headers(init.headers as HeadersInit)
}

function jsonResponse(body: unknown, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers)
  if (!headers.has('content-type')) headers.set('content-type', 'application/json')
  return new Response(JSON.stringify(body), { ...init, headers })
}

describe('veer $fetch wrapper', () => {
  let savedEnv: Record<string, string | undefined>
  let savedWindow: unknown
  let hadWindow: boolean

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    savedEnv = { VEER_BASE_URL: process.env.VEER_BASE_URL }
    delete process.env.VEER_BASE_URL
    hadWindow = typeof window !== 'undefined'
    if (hadWindow) savedWindow = (globalThis as Record<string, unknown>).window
  })

  afterEach(() => {
    vi.unstubAllGlobals()
    resetBaseURLCache()
    for (const [key, value] of Object.entries(savedEnv)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
    if (hadWindow) (globalThis as Record<string, unknown>).window = savedWindow
    else delete (globalThis as Record<string, unknown>).window
  })

  it('resolves relative URLs to VEER_BASE_URL on the server', async () => {
    process.env.VEER_BASE_URL = 'http://localhost:4000'
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await $fetch('/api/me')

    const [url] = fetchMock.mock.calls[0] as [string]
    expect(url).toBe('http://localhost:4000/api/me')
  })

  it('falls back to http://localhost:3000 when VEER_BASE_URL is unset', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await $fetch('/api/me')

    const [url] = fetchMock.mock.calls[0] as [string]
    expect(url).toBe('http://localhost:3000/api/me')
  })

  it('resolves relative URLs to window.location.origin on the client', async () => {
    ;(globalThis as Record<string, unknown>).window = {
      location: { origin: 'https://app.example.com' },
    }
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await $fetch('/api/me')

    const [url] = fetchMock.mock.calls[0] as [string]
    expect(url).toBe('https://app.example.com/api/me')
  })

  it('lets an explicit baseURL override the default', async () => {
    process.env.VEER_BASE_URL = 'http://should-be-ignored'
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await $fetch('/api/me', { baseURL: 'https://override.example.com' })

    const [url] = fetchMock.mock.calls[0] as [string]
    expect(url).toBe('https://override.example.com/api/me')
  })

  it('passes absolute URLs through unchanged (ignoring baseURL)', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await $fetch('https://coreapi.example.com/v1/users')

    const [url] = fetchMock.mock.calls[0] as [string]
    expect(url).toBe('https://coreapi.example.com/v1/users')
  })

  it('forwards cookie and authorization from the SSR request to internal $fetch', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    const ssrRequest = new Request('https://app.example.com/original', {
      headers: {
        cookie: 'sid=abc123',
        authorization: 'Bearer xyz',
        host: 'app.example.com',
        'user-agent': 'Mozilla/5.0',
      },
    })
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(ssrContextOf(ssrRequest), () => $fetch('/api/me'))

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    const outgoingHeaders = init.headers instanceof Headers ? init.headers : new Headers(init.headers as HeadersInit)
    expect(outgoingHeaders.get('cookie')).toBe('sid=abc123')
    expect(outgoingHeaders.get('authorization')).toBe('Bearer xyz')
    expect(outgoingHeaders.get('host')).toBeNull()
    expect(outgoingHeaders.get('user-agent')).toBeNull()
  })

  it('forwards the credentials to an absolute URL on the origin of its own request', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      () => $fetch('https://app.example.com/api/me'),
    )

    expect(sentHeaders().get('cookie')).toBe('sid=abc123')
    expect(sentHeaders().get('authorization')).toBe('Bearer xyz')
  })

  it('does not forward the credentials to an absolute URL on another host', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      () => $fetch('https://coreapi.example.com/v1/users'),
    )

    expect(sentHeaders().get('cookie')).toBeNull()
    expect(sentHeaders().get('authorization')).toBeNull()
  })

  it('does not forward the credentials when an explicit baseURL points to another host', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      () => $fetch('/v1/users', { baseURL: 'https://coreapi.example.com' }),
    )

    expect(sentHeaders().get('cookie')).toBeNull()
    expect(sentHeaders().get('authorization')).toBeNull()
  })

  it('does not forward the credentials to an absolute URL of its own origin when baseURL is another host', async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      () => $fetch('https://app.example.com/api/me', { baseURL: 'https://coreapi.example.com' }),
    )

    const [url] = fetchMock.mock.calls[0] as [string]
    expect(new URL(url).origin).toBe('https://coreapi.example.com')
    expect(sentHeaders().get('cookie')).toBeNull()
    expect(sentHeaders().get('authorization')).toBeNull()
  })

  it('does not forward the credentials to a protocol-relative URL on another host', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      () => $fetch('//coreapi.example.com/v1/users'),
    )

    expect(sentHeaders().get('cookie')).toBeNull()
  })

  it('forwards the credentials when an explicit baseURL is the origin of its own request', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      () => $fetch('/api/me', { baseURL: 'https://app.example.com' }),
    )

    expect(sentHeaders().get('cookie')).toBe('sid=abc123')
  })

  it('forwards the credentials to the base URL the app provides', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    provideBaseURL(createSSRApp(defineComponent({ render: () => null })), 'https://edge.example.com')
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      () => $fetch('https://edge.example.com/api/me'),
    )

    expect(sentHeaders().get('cookie')).toBe('sid=abc123')
  })

  it.each([
    ['URL', (href: string) => new URL(href)],
    ['Request', (href: string) => new Request(href)],
  ])('decides by the origin of a %s object', async (_kind, toTarget) => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    fetchMock.mockImplementation(async () => jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      async () => {
        await $fetch(toTarget('https://app.example.com/api/me') as never)
        await $fetch(toTarget('https://coreapi.example.com/v1/users') as never)
      },
    )

    const [ownCall, foreignCall] = fetchMock.mock.calls as [unknown, RequestInit][]
    expect(new Headers(ownCall?.[1]?.headers).get('cookie')).toBe('sid=abc123')
    expect(new Headers(foreignCall?.[1]?.headers).get('cookie')).toBeNull()
  })

  it('does not forward the credentials of a request in flight to a $fetch made outside of it', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))
    let finishRequest!: () => void
    const requestInFlight = runWithSSRContext(
      ssrContextOf(requestWithSession('https://app.example.com/original')),
      () => new Promise<void>((resolve) => { finishRequest = resolve }),
    )

    await $fetch('/api/me')

    finishRequest()
    await requestInFlight
    expect(sentHeaders().get('cookie')).toBeNull()
    expect(sentHeaders().get('authorization')).toBeNull()
  })

  it('does not forward any header when there is no request in flight', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await $fetch('/api/me')

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    const outgoingHeaders = new Headers(init.headers as HeadersInit)
    expect(outgoingHeaders.get('cookie')).toBeNull()
    expect(outgoingHeaders.get('authorization')).toBeNull()
  })

  it('does not forward SSR headers on the client (browser handles cookies)', async () => {
    ;(globalThis as Record<string, unknown>).window = {
      location: { origin: 'https://app.example.com' },
    }
    hadWindow = true
    const ssrRequest = new Request('https://app.example.com/original', {
      headers: { cookie: 'sid=should-not-leak' },
    })
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(ssrContextOf(ssrRequest), () => $fetch('/api/me'))

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    const outgoingHeaders = init.headers instanceof Headers ? init.headers : new Headers(init.headers as HeadersInit)
    expect(outgoingHeaders.get('cookie')).toBeNull()
  })

  it('user-supplied headers win over forwarded ones', async () => {
    delete (globalThis as Record<string, unknown>).window
    hadWindow = false
    const ssrRequest = new Request('https://app.example.com/original', {
      headers: { cookie: 'sid=forwarded' },
    })
    fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

    await runWithSSRContext(
      ssrContextOf(ssrRequest),
      () => $fetch('/api/me', { headers: { cookie: 'sid=override' } }),
    )

    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    const outgoingHeaders = init.headers instanceof Headers ? init.headers : new Headers(init.headers as HeadersInit)
    expect(outgoingHeaders.get('cookie')).toBe('sid=override')
  })

  describe('with a Request as input', () => {
    function tracedRequest(url: string, headers: HeadersInit = {}): Request {
      return new Request(url, { headers: { 'x-trace': 't1', ...headers } })
    }

    it('sends the headers of the Request together with the forwarded session to its own origin', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => $fetch(tracedRequest('https://app.example.com/api/me')),
      )

      expect(sentHeaders().get('x-trace')).toBe('t1')
      expect(sentHeaders().get('cookie')).toBe('sid=abc123')
      expect(sentHeaders().get('authorization')).toBe('Bearer xyz')
    })

    it('lets the authorization of the Request win over the forwarded one', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => $fetch(tracedRequest('https://app.example.com/api/me', { authorization: 'Bearer service' })),
      )

      expect(sentHeaders().get('authorization')).toBe('Bearer service')
      expect(sentHeaders().get('cookie')).toBe('sid=abc123')
    })

    it('lets options.headers win over the headers of the Request', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => $fetch(tracedRequest('https://app.example.com/api/me'), { headers: { 'x-trace': 't2' } }),
      )

      expect(sentHeaders().get('x-trace')).toBe('t2')
      expect(sentHeaders().get('cookie')).toBe('sid=abc123')
    })

    it('keeps the headers of the Request and does not forward the session to another origin', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => $fetch(tracedRequest('https://coreapi.example.com/v1/users')),
      )

      expect(sentHeaders().get('x-trace')).toBe('t1')
      expect(sentHeaders().get('cookie')).toBeNull()
      expect(sentHeaders().get('authorization')).toBeNull()
    })

    it('merges options.headers over the headers of the Request on the client', async () => {
      ;(globalThis as Record<string, unknown>).window = {
        location: { origin: 'https://app.example.com' },
      }
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

      await $fetch(tracedRequest('https://app.example.com/api/me'), { headers: { 'x-tenant': 'tenant-a' } })

      expect(sentHeaders().get('x-trace')).toBe('t1')
      expect(sentHeaders().get('x-tenant')).toBe('tenant-a')
    })

    it.each<[string, () => (request: Request) => Promise<unknown>]>([
      ['$fetch.raw', () => $fetch.raw],
      ['an instance from $fetch.create', () => $fetch.create({ headers: { 'x-tenant': 'tenant-a' } })],
    ])('sends the headers of the Request and the forwarded session through %s', async (_name, fetcherOf) => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))
      const fetcher = fetcherOf()

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => fetcher(tracedRequest('https://app.example.com/api/me')),
      )

      expect(sentHeaders().get('x-trace')).toBe('t1')
      expect(sentHeaders().get('cookie')).toBe('sid=abc123')
    })
  })

  describe('$fetch.raw', () => {
    it('resolves a relative URL against the same base URL as $fetch and returns the status and the body', async () => {
      process.env.VEER_BASE_URL = 'http://localhost:4000'
      fetchMock.mockResolvedValueOnce(jsonResponse({ id: 'cus_1', name: 'Example Customer' }, { status: 201 }))

      const response = await $fetch.raw('/pg/customers', { method: 'POST', body: { name: 'Example Customer' } })

      const [url] = fetchMock.mock.calls[0] as [string]
      expect(url).toBe('http://localhost:4000/pg/customers')
      expect(response.status).toBe(201)
      expect(response._data).toEqual({ id: 'cus_1', name: 'Example Customer' })
    })

    it('resolves a relative URL to window.location.origin on the client', async () => {
      ;(globalThis as Record<string, unknown>).window = {
        location: { origin: 'https://app.example.com' },
      }
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

      const response = await $fetch.raw('/api/me')

      const [url] = fetchMock.mock.calls[0] as [string]
      expect(url).toBe('https://app.example.com/api/me')
      expect(response._data).toEqual({ ok: true })
    })

    it('forwards the credentials of the SSR request to its own origin', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => $fetch.raw('https://app.example.com/api/me'),
      )

      expect(sentHeaders().get('cookie')).toBe('sid=abc123')
      expect(sentHeaders().get('authorization')).toBe('Bearer xyz')
    })

    it('does not forward the credentials of the SSR request to another origin', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => $fetch.raw('https://coreapi.example.com/v1/users'),
      )

      expect(sentHeaders().get('cookie')).toBeNull()
      expect(sentHeaders().get('authorization')).toBeNull()
    })

    it('rejects an HTTP error with a FetchError carrying its status and data', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ code: 'conflict' }, { status: 409 }))

      const error = await $fetch.raw('/pg/customers', { method: 'POST', body: { name: 'Example Customer' } })
        .then(() => undefined, (rejection: unknown) => rejection)

      expect(error).toBeInstanceOf(VeerFetchError)
      expect(error).toHaveProperty('status', 409)
      expect(error).toHaveProperty('data', { code: 'conflict' })
    })
  })

  describe('$fetch.native', () => {
    it('calls fetch without a base URL nor forwarded headers', async () => {
      fetchMock.mockResolvedValueOnce(new Response('ok'))

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => $fetch.native('/api/me'),
      )

      expect(fetchMock).toHaveBeenCalledWith('/api/me')
    })
  })

  describe('$fetch.create', () => {
    it('applies its defaults and keeps the base URL and forwarded credentials of Veer', async () => {
      process.env.VEER_BASE_URL = 'https://app.example.com'
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))
      const tenantFetch = $fetch.create({ headers: { 'x-tenant': 'tenant-a' } })

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => tenantFetch('/api/me'),
      )

      const [url] = fetchMock.mock.calls[0] as [string]
      expect(url).toBe('https://app.example.com/api/me')
      expect(sentHeaders().get('x-tenant')).toBe('tenant-a')
      expect(sentHeaders().get('cookie')).toBe('sid=abc123')
    })

    it('lets its baseURL win and does not forward the credentials when it points to another origin', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))
      const coreApiFetch = $fetch.create({ baseURL: 'https://coreapi.example.com' })

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => coreApiFetch.raw('/v1/users'),
      )

      const [url] = fetchMock.mock.calls[0] as [string]
      expect(url).toBe('https://coreapi.example.com/v1/users')
      expect(sentHeaders().get('cookie')).toBeNull()
      expect(sentHeaders().get('authorization')).toBeNull()
    })

    it('does not forward the credentials from raw to an absolute URL of its own origin when its baseURL is another host', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))
      const coreApiFetch = $fetch.create({ baseURL: 'https://coreapi.example.com' })

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => coreApiFetch.raw('https://app.example.com/api/me'),
      )

      const [url] = fetchMock.mock.calls[0] as [string]
      expect(new URL(url).origin).toBe('https://coreapi.example.com')
      expect(sentHeaders().get('cookie')).toBeNull()
      expect(sentHeaders().get('authorization')).toBeNull()
    })

    it('lets a default header win over the forwarded one', async () => {
      fetchMock.mockResolvedValueOnce(jsonResponse({ ok: true }))
      const serviceFetch = $fetch.create({ headers: { authorization: 'Bearer service' } })

      await runWithSSRContext(
        ssrContextOf(requestWithSession('https://app.example.com/original')),
        () => serviceFetch('/api/me'),
      )

      expect(sentHeaders().get('authorization')).toBe('Bearer service')
      expect(sentHeaders().get('cookie')).toBe('sid=abc123')
    })
  })
})

describe('veer $fetch exports', () => {
  it('createFetch returns a callable independent instance', () => {
    const instance = createFetch()
    expect(typeof instance).toBe('function')
    expect(instance).not.toBe($fetch)
  })

  it('FetchError re-export matches the ofetch class', () => {
    const a = new VeerFetchError('test')
    const b = new FetchError('test')
    expect(a).toBeInstanceOf(FetchError)
    expect(b).toBeInstanceOf(VeerFetchError)
  })

  it('FetchOptions is usable as a type', () => {
    const opts: FetchOptions = { method: 'POST' }
    expect(opts.method).toBe('POST')
  })

  it('$fetch itself is callable', () => {
    expect(typeof $fetch).toBe('function')
  })

  it.each([
    ['$fetch', () => $fetch],
    ['an instance from $fetch.create', () => $fetch.create({})],
  ])('%s carries raw, native and create', (_name, instanceOf) => {
    const instance = instanceOf()
    for (const method of ['raw', 'native', 'create'] as const) {
      expect(instance[method], method).toBeTypeOf('function')
    }
  })

  it('$fetch is distinct from the raw ofetch $fetch (it carries defaults)', () => {
    expect($fetch).not.toBe(ofetch$fetch)
    expect(ofetchCreateFetch).toBeDefined()
  })
})
