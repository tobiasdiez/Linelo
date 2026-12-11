import { defineComponent, h, nextTick, ref } from 'vue'
import { describe, expect, it, onTestFinished, vi } from 'vite-plus/test'
import { render } from '@nuxt/test-utils/browser'

type Handler = () => void

function press(key: string, { repeat = false } = {}): void {
  globalThis.dispatchEvent(new KeyboardEvent('keydown', { key, repeat }))
}

/** Renders a text field and the shortcuts `keys` answers. */
async function withShortcuts(keys: () => Parameters<typeof useShortcuts>[0]): Promise<void> {
  const host = defineComponent({
    setup() {
      useShortcuts(keys())
      return () => h('textarea', { 'aria-label': 'Note' })
    },
  })
  const screen = await render(host)
  onTestFinished(() => screen.unmount())
}

describe('shortcuts', () => {
  it('runs once per key press, also when the key is held down', async () => {
    expect.hasAssertions()
    const onLeft = vi.fn<Handler>()
    await withShortcuts(() => ({ arrowleft: onLeft }))

    press('ArrowLeft')
    press('ArrowLeft', { repeat: true })
    press('ArrowLeft', { repeat: true })

    expect(onLeft.mock.calls).toStrictEqual([[]])
  })

  it('does nothing while a menu or dialog is open', async () => {
    expect.hasAssertions()
    const onLeft = vi.fn<Handler>()
    await withShortcuts(() => ({ arrowleft: onLeft }))
    const menu = document.createElement('div')
    menu.setAttribute('role', 'menu')
    document.body.append(menu)
    onTestFinished(() => menu.remove())

    press('ArrowLeft')

    expect(onLeft).not.toHaveBeenCalled()
  })

  it('works while typing only where asked to', async () => {
    expect.hasAssertions()
    const onLeft = vi.fn<Handler>()
    const onEscape = vi.fn<Handler>()
    await withShortcuts(() => ({
      arrowleft: onLeft,
      escape: { usingInput: true, handler: onEscape },
    }))
    document.querySelector('textarea')?.focus()

    press('ArrowLeft')
    press('Escape')

    expect({ left: onLeft.mock.calls.length, escape: onEscape.mock.calls.length }).toStrictEqual({
      left: 0,
      escape: 1,
    })
  })

  it('follows keys that change', async () => {
    expect.hasAssertions()
    const count = ref(1)
    const chosen = vi.fn<(position: number) => void>()
    await withShortcuts(
      () => () =>
        Object.fromEntries(
          Array.from({ length: count.value }, (_, index) => [
            String(index + 1),
            () => chosen(index + 1),
          ]),
        ),
    )

    press('2')
    count.value = 2
    await nextTick()
    press('2')

    expect(chosen.mock.calls).toStrictEqual([[2]])
  })
})
