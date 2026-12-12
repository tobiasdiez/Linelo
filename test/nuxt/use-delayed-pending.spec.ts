import { defineComponent, ref } from 'vue'
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test'
import type { Ref } from 'vue'
import { render } from '@nuxt/test-utils/browser'

const DELAY_MS = useDelayedPending.delayMs

/** Renders a component that shows a spinner for `busy`; unmounts it after the test. */
async function withPending(): Promise<{
  busy: Ref<boolean>
  showPending: Readonly<Ref<boolean>>
  unmount: () => Promise<void>
}> {
  const busy = ref(false)
  let showPending: Readonly<Ref<boolean>> = ref(false)
  const host = defineComponent({
    setup() {
      showPending = useDelayedPending(() => busy.value)
      return () => undefined
    },
  })
  const screen = await render(host)
  let mounted = true
  async function unmount(): Promise<void> {
    if (mounted) {
      mounted = false
      await screen.unmount()
    }
  }
  onTestFinished(unmount)
  vi.useFakeTimers()
  onTestFinished(() => {
    vi.useRealTimers()
  })
  return { busy, showPending, unmount }
}

describe('delayed pending', () => {
  it('shows the spinner only once the wait is noticeable, until it is done', async () => {
    expect.hasAssertions()

    const { busy, showPending } = await withPending()

    busy.value = true
    vi.advanceTimersByTime(DELAY_MS - 1)
    const beforeDelay = showPending.value
    vi.advanceTimersByTime(1)
    const atDelay = showPending.value
    busy.value = false

    expect({ beforeDelay, atDelay, done: showPending.value }).toStrictEqual({
      beforeDelay: false,
      atDelay: true,
      done: false,
    })
  })

  it('shows no spinner for a quick answer, also not after the delay', async () => {
    expect.hasAssertions()

    const { busy, showPending } = await withPending()

    busy.value = true
    vi.advanceTimersByTime(DELAY_MS - 1)
    busy.value = false
    vi.advanceTimersByTime(DELAY_MS)

    expect({ showPending: showPending.value }).toStrictEqual({ showPending: false })
  })

  it('waits the full delay again for the next wait', async () => {
    expect.hasAssertions()

    const { busy, showPending } = await withPending()

    busy.value = true
    vi.advanceTimersByTime(DELAY_MS)
    busy.value = false
    busy.value = true
    vi.advanceTimersByTime(DELAY_MS - 1)

    expect({ showPending: showPending.value }).toStrictEqual({ showPending: false })
  })

  it('stops waiting when the component unmounts', async () => {
    expect.hasAssertions()

    const { busy, showPending, unmount } = await withPending()

    busy.value = true
    await unmount()
    vi.advanceTimersByTime(DELAY_MS)

    expect({ showPending: showPending.value }).toStrictEqual({ showPending: false })
  })
})
