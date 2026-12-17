import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSSRApp, defineComponent } from 'vue'
import {
  $fetch,
  createVeerApp,
  createVeerState,
  tryUseVeerApp,
  useCookie,
  useRequestHeaders,
  useRequestURL,
  useState,
} from '../../lib'
import { getSSRContext } from '../../lib/runtime/app-context'
import { runWithSSRContext } from '../../lib/server/request-context'
import type { VeerSSRContext } from '../../lib/types/ssr-context'

interface Person {
  name: string
  cookie: string
  authorization: string
}

const lucia: Person = { name: 'lucia', cookie: 'session=lucia', authorization: 'Bearer token-lucia' }
const marco: Person = { name: 'marco', cookie: 'session=marco', authorization: 'Bearer token-marco' }

const CONCURRENT_REQUESTS = 40

function concurrentPeople(): Person[] {
  return Array.from({ length: CONCURRENT_REQUESTS }, (_, index) => (index % 2 === 0 ? lucia : marco))
}

function waitStaggered(index: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, (index * 7) % 13))
}

function createRequestContext(person: Person): VeerSSRContext {
  const ssrContext: VeerSSRContext = {
    url: `/${person.name}`,
    request: new Request(`https://app.example.com/${person.name}`, {
      headers: { cookie: person.cookie, authorization: person.authorization },
    }),
    modules: new Set<string>(),
    payload: {},
    pending: new Map(),
    runtimeConfig: { public: {} },
    async awaitAll() {},
  }
  ssrContext.veerApp = createVeerApp({
    vueApp: createSSRApp(defineComponent({ render: () => null })),
    router: {} as never,
    config: { public: {} },
    ssrContext,
    state: createVeerState(),
  })
  return ssrContext
}

function runConcurrently<T>(work: (person: Person, index: number) => Promise<T>): Promise<T[]> {
  return Promise.all(
    concurrentPeople().map((person, index) =>
      runWithSSRContext(createRequestContext(person), () => work(person, index)),
    ),
  )
}

describe('request context isolation', () => {
  let fetchMock: ReturnType<typeof vi.fn>

  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response('{}', { headers: { 'content-type': 'application/json' } }))
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('forwards to each $fetch made after an await only the cookie and authorization of its own request', async () => {
    await runConcurrently(async (person, index) => {
      await waitStaggered(index)
      await $fetch('/api/me', { query: { person: person.name } })
    })

    expect(fetchMock).toHaveBeenCalledTimes(CONCURRENT_REQUESTS)
    for (const [url, init] of fetchMock.mock.calls as [string, RequestInit][]) {
      const owner = new URL(url).searchParams.get('person')
      const person = owner === lucia.name ? lucia : marco
      const headers = new Headers(init.headers)
      expect(headers.get('cookie')).toBe(person.cookie)
      expect(headers.get('authorization')).toBe(person.authorization)
    }
  })

  it('keeps useState, useCookie, useRequestHeaders and useRequestURL on their own request after an await', async () => {
    const seen = await runConcurrently(async (person, index) => {
      useState('auth:user', () => person.name)
      await waitStaggered(index)
      return {
        person,
        user: useState<string>('auth:user').value,
        session: useCookie('session').value,
        cookieHeader: useRequestHeaders().cookie,
        pathname: useRequestURL().pathname,
      }
    })

    for (const { person, user, session, cookieHeader, pathname } of seen) {
      expect(user).toBe(person.name)
      expect(session).toBe(person.name)
      expect(cookieHeader).toBe(person.cookie)
      expect(pathname).toBe(`/${person.name}`)
    }
  })

  it('leaves no request context behind once the request finishes', async () => {
    await runConcurrently(async (_person, index) => {
      await waitStaggered(index)
    })

    expect(getSSRContext()).toBeUndefined()
    expect(tryUseVeerApp()).toBeNull()
  })
})
