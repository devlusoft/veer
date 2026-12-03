import { createSSRApp, defineComponent, h, ref } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { VeerRoot } from '../../lib/components/veer-root'
import { createStreamableHead } from '../../lib/runtime/server-head'
import { provideError, showError, type VeerError } from '../../lib/runtime'
import type { VeerSSRContext } from '../../lib/types/ssr-context'

const ErrorPage = defineComponent({
  name: 'ErrorPage',
  props: { error: { type: Object, required: true } },
  setup(props) {
    return () => h('p', `error ${(props.error as VeerError).status}`)
  },
})

function renderRoot(app: ReturnType<typeof defineComponent>, ssrContext: Partial<VeerSSRContext>): Promise<string> {
  const vueApp = createSSRApp(VeerRoot, { app, errorComponent: ErrorPage })
  vueApp.use(createStreamableHead().head)
  provideError(vueApp, ref(ssrContext.error ?? null))
  return renderToString(vueApp, ssrContext)
}

describe('VeerRoot during SSR', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('records an error thrown by showError in setup as the request error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const FailingPage = defineComponent({
      name: 'FailingPage',
      setup() {
        showError({ statusCode: 402, statusMessage: 'Payment Required', data: { orderId: 7 } })
      },
    })
    const ssrContext: Partial<VeerSSRContext> = {}

    await renderRoot(FailingPage, ssrContext)

    expect(ssrContext.error?.status).toBe(402)
    expect(ssrContext.error?.data).toEqual({ orderId: 7 })
  })

  it('records an Error thrown in setup as a 500 request error', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    const FailingPage = defineComponent({
      name: 'FailingPage',
      setup() {
        throw new Error('boom')
      },
    })
    const ssrContext: Partial<VeerSSRContext> = {}

    await renderRoot(FailingPage, ssrContext)

    expect(ssrContext.error?.status).toBe(500)
  })

  it('leaves the request without an error when the page renders', async () => {
    const Page = defineComponent({ name: 'PlainPage', setup: () => () => h('p', 'page') })
    const ssrContext: Partial<VeerSSRContext> = {}

    expect(await renderRoot(Page, ssrContext)).toContain('page')
    expect(ssrContext.error).toBeUndefined()
  })
})
