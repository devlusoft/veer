import { AsyncLocalStorage } from 'node:async_hooks'
import { SSR_CONTEXT_STORAGE_KEY, type SSRContextStorageHolder } from '../runtime/app-context'
import type { VeerSSRContext } from '../types/ssr-context'

function ssrContextStorage(): AsyncLocalStorage<VeerSSRContext> {
  const holder = globalThis as SSRContextStorageHolder
  const existing = holder[SSR_CONTEXT_STORAGE_KEY]
  if (existing) return existing
  const created = new AsyncLocalStorage<VeerSSRContext>()
  holder[SSR_CONTEXT_STORAGE_KEY] = created
  return created
}

export function runWithSSRContext<T>(ssrContext: VeerSSRContext, fn: () => T): T {
  return ssrContextStorage().run(ssrContext, fn)
}
