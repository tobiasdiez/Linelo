import type { MaybeRefOrGetter, Ref } from 'vue'

/**
 * For a status shown in place of the content, with a "Try again" button: focus moves
 * to its title when it is shown, which announces it. The button is disabled while
 * trying again, which drops focus, so focus goes back to it after a retry that failed.
 * Answers whether trying again failed while the status was shown.
 */
function useRetryStatus(
  root: MaybeRefOrGetter<HTMLElement | null | undefined>,
  busy: () => boolean,
): Readonly<Ref<boolean>> {
  const retryFailed = ref(false)

  onMounted(() => {
    toValue(root)?.querySelector('h1')?.focus()
  })

  watch(busy, async (isBusy, wasBusy) => {
    if (isBusy || !wasBusy) {
      return
    }
    retryFailed.value = true
    await nextTick()
    toValue(root)?.querySelector('button')?.focus()
  })

  return readonly(retryFailed)
}

export default useRetryStatus
