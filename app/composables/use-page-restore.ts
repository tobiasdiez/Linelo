/**
 * Calls `onRestore` when the browser restores this page from its back/forward cache,
 * for example on Back from Microsoft's page: the page comes back as it was left, still busy.
 */
function usePageRestore(onRestore: () => void): void {
  function onPageShow(event: PageTransitionEvent): void {
    if (event.persisted) {
      onRestore()
    }
  }

  onMounted(() => window.addEventListener('pageshow', onPageShow))
  onBeforeUnmount(() => window.removeEventListener('pageshow', onPageShow))
}

export default usePageRestore
