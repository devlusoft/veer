import {
  $fetch as ofetch,
  createFetch as ofetchCreateFetch,
  FetchError,
  type $Fetch,
  type CreateFetchOptions,
  type FetchContext,
  type FetchOptions,
  type FetchResponse,
  type FetchRequest,
  type ResponseType,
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

function originOf(value: string | undefined, base?: string): string | undefined {
  if (!value) return undefined
  try {
    return new URL(value, base).origin
  } catch {
    return undefined
  }
}

function resolveTargetOrigins(url: unknown, baseURL: string | undefined): (string | undefined)[] {
  if (url instanceof Request) return [originOf(url.url)]
  if (url instanceof URL) return [url.origin]
  if (typeof url !== 'string') return [undefined]
  const urlOrigin = originOf(url, baseURL)
  return baseURL ? [originOf(baseURL), urlOrigin] : [urlOrigin]
}

function isOwnOrigin(targetOrigin: string | undefined, request: Request): boolean {
  if (!targetOrigin) return false
  return [request.url, defaultBaseURL(), useBaseURL()].some((own) => originOf(own) === targetOrigin)
}

function getForwardedSSRHeaders(targetOrigins: (string | undefined)[]): Record<string, string> {
  if (typeof window !== 'undefined') return {}
  const request = getSSRContext()?.request
  if (!request || !targetOrigins.every((origin) => isOwnOrigin(origin, request))) return {}
  const forwarded: Record<string, string> = {}
  for (const key of FORWARDED_SSR_HEADERS) {
    const value = request.headers.get(key)
    if (value) forwarded[key] = value
  }
  return forwarded
}

function mergeForwardedHeaders(
  headers: HeadersInit | undefined,
  defaultHeaders: HeadersInit | undefined,
  forwarded: Record<string, string>,
): HeadersInit | undefined {
  const defaults = new Headers(defaultHeaders)
  const missing = Object.entries(forwarded).filter(([key]) => !defaults.has(key))
  if (missing.length === 0) return headers
  const merged = new Headers(headers)
  for (const [key, value] of missing) {
    if (!merged.has(key)) merged.set(key, value)
  }
  return merged
}

function overlayHeaders(base: Headers, overrides: HeadersInit | undefined): Headers {
  const merged = new Headers(base)
  new Headers(overrides).forEach((value, key) => merged.set(key, value))
  return merged
}

function resolveHeaders(
  request: FetchRequest,
  headers: HeadersInit | undefined,
  defaultHeaders: HeadersInit | undefined,
  forwarded: Record<string, string>,
): HeadersInit | undefined {
  const ownHeaders = request instanceof Request ? overlayHeaders(request.headers, headers) : headers
  return mergeForwardedHeaders(ownHeaders, defaultHeaders, forwarded)
}

function withVeerDefaults<R extends ResponseType>(
  request: FetchRequest,
  options: FetchOptions<R> | undefined,
  defaults: FetchOptions,
): FetchOptions<R> {
  const baseURL =
    options?.baseURL
    ?? defaults.baseURL
    ?? (isAbsoluteHttpUrl(request) ? undefined : defaultBaseURL())
  const forwarded = getForwardedSSRHeaders(resolveTargetOrigins(request, baseURL))
  return {
    ...options,
    headers: resolveHeaders(request, options?.headers, defaults.headers, forwarded),
    baseURL,
  }
}

function createVeerFetch(base: $Fetch, defaults: FetchOptions): $Fetch {
  function veerFetch<T, R extends ResponseType = 'json'>(request: FetchRequest, options?: FetchOptions<R>) {
    return base<T, R>(request, withVeerDefaults(request, options, defaults))
  }
  function raw<T, R extends ResponseType = 'json'>(request: FetchRequest, options?: FetchOptions<R>) {
    return base.raw<T, R>(request, withVeerDefaults(request, options, defaults))
  }
  function create(createDefaults: FetchOptions, globalOptions?: CreateFetchOptions): $Fetch {
    return createVeerFetch(base.create(createDefaults, globalOptions), {
      ...defaults,
      ...globalOptions?.defaults,
      ...createDefaults,
    })
  }
  return Object.assign(veerFetch, { raw, native: base.native, create })
}

export const $fetch: $Fetch = createVeerFetch(ofetch, {})

export { FetchError }
export type { $Fetch, CreateFetchOptions, FetchContext, FetchOptions, FetchResponse, FetchRequest }

export const createFetch = ofetchCreateFetch
