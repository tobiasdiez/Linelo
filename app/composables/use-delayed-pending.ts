import type { Ref } from 'vue'

/** Waits shorter than this show no spinner, so quick answers do not flicker. */
const PENDING_DELAY_MS = 300

/**
 * Whether to show a spinner for the wait `busy` reports: only once it has been busy
 * for a noticeable while, and never after it is done.
 */
function useDelayedPending(busy: () => boolean): Readonly<Ref<boolean>> {
  const showPending = ref(false)
  const timer: { id?: ReturnType<typeof setTimeout> } = {}

  watch(
    busy,
    isBusy => {
      clearTimeout(timer.id)
      showPending.value = false
      if (isBusy) {
        timer.id = setTimeout(() => {
          showPending.value = true
        }, PENDING_DELAY_MS)
      }
    },
    { flush: 'sync' },
  )
  onBeforeUnmount(() => clearTimeout(timer.id))

  return readonly(showPending)
}

useDelayedPending.delayMs = PENDING_DELAY_MS

export default useDelayedPending
