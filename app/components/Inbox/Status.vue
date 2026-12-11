<script setup lang="ts">
import type { ButtonProps } from '@nuxt/ui'

const {
  state,
  busy = false,
  stillFailing = false,
} = defineProps<{
  /** `checking`: an empty queue looks once more for new mail. `failed`: the inbox did not load. */
  state: 'checking' | 'failed'
  /** True while trying again. */
  busy?: boolean
  /** "Try again" failed before, also when the status was shown anew since. */
  stillFailing?: boolean
}>()

const emit = defineEmits<{
  retry: []
}>()

const root = useTemplateRef<HTMLElement>('root')
// In place of the message being decided: focus goes to its title
/** Trying again failed too, while this status was shown; said in a status line, so it does not go unnoticed. */
const retryFailed = useRetryStatus(root, () => state === 'failed' && busy)

const title = computed(() =>
  state === 'checking' ? 'Checking for new mail.' : "Your inbox didn't load.",
)
const description = computed(() =>
  state === 'failed' ? "Linelo couldn't reach your mailbox just now." : undefined,
)
const actions = computed<ButtonProps[]>(() =>
  state === 'failed'
    ? [
        {
          label: 'Try again',
          color: 'primary',
          variant: 'solid',
          size: 'lg',
          loading: busy,
          onClick: () => emit('retry'),
        },
      ]
    : [],
)
</script>

<template>
  <!-- In place of the decision screen -->
  <div ref="root" class="mx-auto max-w-xl px-6 py-24 motion-safe:animate-fade-in">
    <UEmpty
      :as="{ title: focusableTitle }"
      :title="title"
      :description="description"
      :actions="actions"
      variant="naked"
      size="xl"
    />
    <p role="status" class="text-center text-sm text-muted">
      <template v-if="(stillFailing || retryFailed) && state === 'failed'">
        Still can't reach your mailbox.
      </template>
    </p>
  </div>
</template>
