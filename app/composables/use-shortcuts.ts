import type { MaybeRefOrGetter } from 'vue'

type ShortcutHandler = () => void

/** What a key does; with `usingInput`, also while typing in a field. */
type Shortcut = ShortcutHandler | { handler: ShortcutHandler; usingInput: boolean }

/**
 * Keeps a handler from running on a held-down key's repeats, and while a menu or
 * dialog is open: keys pressed then belong to it.
 */
function guarded(handler: ShortcutHandler): (event?: KeyboardEvent) => void {
  return event => {
    if (!event?.repeat && !menuOrDialogOpen()) {
      handler()
    }
  }
}

/**
 * Keyboard shortcuts through Nuxt UI's `defineShortcuts`, keyed as it names them
 * (`h`, `arrowleft`, `meta_enter`). Each runs once per key press and does nothing
 * while a menu or dialog is open.
 */
function useShortcuts(shortcuts: MaybeRefOrGetter<Record<string, Shortcut>>): void {
  defineShortcuts(
    computed(() =>
      Object.fromEntries(
        Object.entries(toValue(shortcuts)).map(([key, entry]) => [
          key,
          typeof entry === 'function'
            ? guarded(entry)
            : { ...entry, handler: guarded(entry.handler) },
        ]),
      ),
    ),
  )
}

export default useShortcuts
