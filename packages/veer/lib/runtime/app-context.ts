import type { AsyncLocalStorage } from 'node:async_hooks'
import { hasInjectionContext, inject, type InjectionKey } from 'vue'
import type { VeerApp } from '../plugins/runtime'
import type { VeerSSRContext } from '../types/ssr-context'

export const VEER_APP_INJECTION_KEY: InjectionKey<VeerApp> =
  Symbol.for('@devlusoft/veer-app') as unknown as InjectionKey<VeerApp>

export const SSR_CONTEXT_STORAGE_KEY = Symbol.for('@devlusoft/veer-ssr-context')

export interface SSRContextStorageHolder {
  [SSR_CONTEXT_STORAGE_KEY]?: AsyncLocalStorage<VeerSSRContext>
}

function currentSSRContext(): VeerSSRContext | undefined {
  return (globalThis as SSRContextStorageHolder)[SSR_CONTEXT_STORAGE_KEY]?.getStore()
}

export function tryUseVeerApp(): VeerApp | null {
  if (hasInjectionContext()) {
    const fromInject = inject(VEER_APP_INJECTION_KEY, undefined)
    if (fromInject) return fromInject
  }
  if (typeof window === 'undefined') {
    const fromSSR = currentSSRContext()
    if (fromSSR?.veerApp) return fromSSR.veerApp
  }
  return null
}

export function getSSRContext(): VeerSSRContext | undefined {
  if (typeof window !== 'undefined') return undefined
  const veerApp = tryUseVeerApp()
  if (veerApp?.ssrContext) return veerApp.ssrContext as VeerSSRContext
  return currentSSRContext()
}
