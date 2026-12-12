import { defineComponent, h, nextTick, ref, shallowRef } from 'vue'
import { describe, expect, it, onTestFinished } from 'vite-plus/test'
import { page } from 'vite-plus/test/browser'
import { render } from '@nuxt/test-utils/browser'

/** A component that exposes `focus`, which focuses an element inside it. */
const ExposesFocus = defineComponent({
  setup(_, { expose }) {
    const inner = shallowRef<HTMLElement>()
    expose({ focus: () => inner.value?.focus() })
    return () => h('div', [h('span', 'Card'), h('button', { ref: inner }, 'Inside')])
  },
})

/** A component that exposes nothing: its root element takes focus. */
const RootOnly = defineComponent({
  setup(_, { expose }) {
    expose()
    return () => h('button', 'Root')
  },
})

type Key = 'element' | 'exposed' | 'root'

async function withRegistry(): Promise<{
  focus: (key: Key) => void
  showRoot: { value: boolean }
}> {
  const showRoot = ref(true)
  let registry = useFocusRegistryStub()
  const host = defineComponent({
    setup() {
      registry = useFocusRegistry<Key>()
      return () =>
        h('div', [
          h('button', { ref: el => registry.register('element', el) }, 'Element'),
          h(ExposesFocus, { ref: instance => registry.register('exposed', instance) }),
          showRoot.value
            ? h(RootOnly, { ref: instance => registry.register('root', instance) })
            : undefined,
        ])
    },
  })
  const screen = await render(host)
  onTestFinished(() => screen.unmount())
  return { focus: key => registry.focus(key), showRoot }
}

/** Stands in until the host's setup ran. */
function useFocusRegistryStub(): ReturnType<typeof useFocusRegistry<Key>> {
  return { register: () => undefined, focus: () => undefined }
}

describe('focus registry', () => {
  it('focuses an element, a component through its `focus`, or a component’s root', async () => {
    expect.hasAssertions()

    const { focus } = await withRegistry()

    focus('element')

    await expect.element(page.getByRole('button', { name: 'Element' })).toHaveFocus()

    focus('exposed')

    await expect.element(page.getByRole('button', { name: 'Inside' })).toHaveFocus()

    focus('root')

    await expect.element(page.getByRole('button', { name: 'Root' })).toHaveFocus()
  })

  it('forgets what unmounted', async () => {
    expect.hasAssertions()

    const { focus, showRoot } = await withRegistry()
    focus('element')

    showRoot.value = false
    await nextTick()
    focus('root')

    await expect.element(page.getByRole('button', { name: 'Element' })).toHaveFocus()
  })
})
