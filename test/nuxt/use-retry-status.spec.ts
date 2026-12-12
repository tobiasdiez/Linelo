import { defineComponent, h, nextTick, ref, shallowRef } from 'vue'
import { describe, expect, it, onTestFinished } from 'vite-plus/test'
import type { Ref } from 'vue'
import { page } from 'vite-plus/test/browser'
import { render } from '@nuxt/test-utils/browser'

/**
 * Renders a status with a title and a "Try again" button that is disabled while busy.
 * It is shown once rendering is done, in place of other content, as on the pages.
 */
async function withStatus(): Promise<{
  busy: Ref<boolean>
  retryFailed: Readonly<Ref<boolean>>
}> {
  const busy = ref(false)
  const shown = ref(false)
  let retryFailed: Readonly<Ref<boolean>> = ref(false)
  const status = defineComponent({
    setup() {
      const root = shallowRef<HTMLElement>()
      retryFailed = useRetryStatus(root, () => busy.value)
      return () =>
        h('div', { ref: root }, [
          h('h1', { tabindex: -1 }, 'Your calendar didn’t load.'),
          h('button', { disabled: busy.value }, 'Try again'),
        ])
    },
  })
  const host = defineComponent({
    setup: () => () => (shown.value ? h(status) : h('p', 'The week')),
  })
  const screen = await render(host)
  onTestFinished(() => screen.unmount())
  shown.value = true
  await nextTick()
  return { busy, retryFailed }
}

describe('retry status', () => {
  it('moves focus to the title when it is shown', async () => {
    expect.hasAssertions()

    const { retryFailed } = await withStatus()

    await expect.element(page.getByRole('heading')).toHaveFocus()
    expect({ retryFailed: retryFailed.value }).toStrictEqual({ retryFailed: false })
  })

  it('gives focus back to the button after a retry that failed, and says so', async () => {
    expect.hasAssertions()

    const { busy, retryFailed } = await withStatus()
    const button = page.getByRole('button', { name: 'Try again' })
    button.element().focus()

    busy.value = true
    await nextTick()
    const failedWhileBusy = retryFailed.value
    busy.value = false

    await expect.element(button).toHaveFocus()
    expect({ failedWhileBusy, failed: retryFailed.value }).toStrictEqual({
      failedWhileBusy: false,
      failed: true,
    })
  })
})
