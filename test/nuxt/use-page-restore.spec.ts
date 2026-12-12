import { describe, expect, it, vi } from 'vite-plus/test'
import { defineComponent } from 'vue'
import { render } from '@nuxt/test-utils/browser'

function pageShow(persisted: boolean): void {
  globalThis.dispatchEvent(new PageTransitionEvent('pageshow', { persisted }))
}

describe('page restore', () => {
  it('reacts only to a restore from the back/forward cache, while mounted', async () => {
    expect.hasAssertions()

    const onRestore = vi.fn<() => void>()
    const host = defineComponent({
      setup() {
        usePageRestore(onRestore)
        return () => undefined
      },
    })
    const screen = await render(host)

    // A fresh load, then a restore
    pageShow(false)
    pageShow(true)
    await screen.unmount()
    pageShow(true)

    expect(onRestore.mock.calls).toStrictEqual([[]])
  })
})
