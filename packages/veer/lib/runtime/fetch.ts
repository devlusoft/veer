import {
  $fetch as ofetchRaw,
  createFetch as ofetchCreateFetch,
  FetchError,
  type $Fetch,
  type CreateFetchOptions,
  type FetchContext,
  type FetchOptions,
  type FetchResponse,
  type FetchRequest,
} from 'ofetch'
import { toValue } from 'vue'
import { getSSRContext } from './app-context'
import { useBaseURL } from './base-url'

export function resolveBaseURL(explicit?: unknown): string {
  const v = explicit !== undefined ? toValue(explicit) as string | undefined : undefined
  if (v) return v
  if (typeof window !== 'undefined') {
    return window.location?.origin ?? ''
  }

  const request = getSSRContext()?.request
  if (request) {
    try {
      return new URL(request.url).origin
    } catch {
    }
  }
  return useBaseURL() ?? process.env.VEER_BASE_URL ?? 'http://localhost:3000'
}

function defaultBaseURL(): string {
  if (typeof window !== 'undefined') {
    return window.location?.origin ?? ''
  }
  return process.env.VEER_BASE_URL ?? 'http://localhost:3000'
}

function isAbsoluteHttpUrl(url: unknown): boolean {
  return typeof url === 'string' && /^https?:\/\//i.test(url)
}

const FORWARDED_SSR_HEADERS = ['cookie', 'authorization'] as const

function originOf(value: string | undefined): string | undefined {
  if (!value) return undefined
  try {
    return new URL(value).origin
  } catch {
    return undefined
  }
}

function resolveTargetOrigin(url: unknown, baseURL: string | undefined): string | undefined {
  const target = url instanceof Request ? url.url : url instanceof URL ? url.href : url
  if (typeof target !== 'string') return undefined
  try {
    return new URL(target, baseURL).origin
  } catch {
    return undefined
  }
}

function isOwnOrigin(targetOrigin: string | undefined, request: Request): boolean {
  if (!targetOrigin) return false
  return [request.url, defaultBaseURL(), useBaseURL()].some((own) => originOf(own) === targetOrigin)
}

function getForwardedSSRHeaders(targetOrigin: string | undefined): Record<string, string> {
  if (typeof window !== 'undefined') return {}
  const request = getSSRContext()?.request
  if (!request || !isOwnOrigin(targetOrigin, request)) return {}
  const forwarded: Record<string, string> = {}
  for (const key of FORWARDED_SSR_HEADERS) {
    const value = request.headers.get(key)
    if (value) forwarded[key] = value
  }
  return forwarded
}

export const $fetch: $Fetch = ((url: unknown, options?: FetchOptions) => {
  const opts = (options ?? {}) as { baseURL?: string } & Record<string, unknown>
  const baseURL =
    opts.baseURL
    ?? (isAbsoluteHttpUrl(url) ? undefined : defaultBaseURL())

  const forwarded = getForwardedSSRHeaders(resolveTargetOrigin(url, baseURL))
  let headers: HeadersInit | undefined = opts.headers as HeadersInit | undefined
  if (Object.keys(forwarded).length > 0) {
    const merged = new Headers(headers)
    for (const [key, value] of Object.entries(forwarded)) {
      if (!merged.has(key)) merged.set(key, value)
    }
    headers = merged
  }

  return ofetchRaw(url as never, {
    ...opts,
    headers,
    baseURL,
  } as never)
}) as $Fetch

export { FetchError }
export type { $Fetch, CreateFetchOptions, FetchContext, FetchOptions, FetchResponse, FetchRequest }

export const createFetch = ofetchCreateFetch
