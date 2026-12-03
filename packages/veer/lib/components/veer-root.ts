import {
  defineComponent,
  h,
  inject,
  onErrorCaptured,
  ssrContextKey,
  Suspense,
  type Component,
  type PropType,
} from 'vue'
import { useHead } from '@unhead/vue'
import { createError, useError } from '../runtime'
import type { VeerSSRContext } from '../types/ssr-context'

export const VeerRoot = defineComponent({
  name: 'VeerRoot',
  inheritAttrs: false,
  props: {
    app: {
      type: [Object, Function] as PropType<Component>,
      required: true,
    },
    errorComponent: {
      type: [Object, Function] as PropType<Component>,
      required: true,
    },
  },
  setup(props) {
    useHead({
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1.0' },
      ],
    })

    const error = useError()
    const ssrContext = inject<VeerSSRContext | null>(ssrContextKey, null)

    onErrorCaptured((err) => {
      console.error('[veer] captured error:', err)
      error.value = createError(err instanceof Error ? err : String(err))
      if (ssrContext) ssrContext.error = error.value
      return false
    })

    return () => {
      if (error.value) {
        return h(props.errorComponent as Component, { error: error.value })
      }

      return h(Suspense, null, {
        default: () => h(props.app as Component),
      })
    }
  },
})