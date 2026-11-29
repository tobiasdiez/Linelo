import type { ComponentPublicInstance } from 'vue'

interface Focusable {
  focus: () => void
}

interface FocusRegistry<Key> {
  /**
   * For a function ref: keeps the element, or the component (one that exposes `focus`,
   * otherwise its root element), under `key`; `null` on unmount forgets it.
   */
  register: (key: Key, instance: Element | ComponentPublicInstance | null) => void
  /** Moves focus to what is kept under `key`, if anything. */
  focus: (key: Key) => void
}

function isFocusable(value: unknown): value is Focusable {
  return (
    typeof value === 'object' &&
    value !== null &&
    'focus' in value &&
    typeof value.focus === 'function'
  )
}

/** Controls by key, such as a list's buttons, so focus can move to one of them by its key. */
function useFocusRegistry<Key>(): FocusRegistry<Key> {
  const targets = new Map<Key, Focusable>()

  function register(key: Key, instance: Element | ComponentPublicInstance | null): void {
    const target: unknown =
      instance && !isFocusable(instance) && '$el' in instance ? instance.$el : instance
    if (isFocusable(target)) {
      targets.set(key, target)
    } else {
      targets.delete(key)
    }
  }

  function focus(key: Key): void {
    targets.get(key)?.focus()
  }

  return { register, focus }
}

export default useFocusRegistry
