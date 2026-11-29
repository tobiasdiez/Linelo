<script setup lang="ts">
import type { ButtonProps } from '@nuxt/ui'

const { busy = false } = defineProps<{
  /** True while trying again. */
  busy?: boolean
}>()

const emit = defineEmits<{
  retry: []
}>()

const root = useTemplateRef<HTMLElement>('root')
// In place of the week: focus goes to its title
/** Trying again failed too; said in a status line, so it does not go unnoticed. */
const stillFailing = useRetryStatus(root, () => busy)

const actions = computed<ButtonProps[]>(() => [
  {
    label: 'Try again',
    color: 'primary',
    variant: 'solid',
    size: 'lg',
    loading: busy,
    onClick: () => emit('retry'),
  },
])
</script>

<template>
  <div ref="root" class="mx-auto max-w-xl px-6 py-24 motion-safe:animate-fade-in">
    <UEmpty
      :as="{ title: focusableTitle }"
      title="Your calendar didn't load."
      description="Linelo couldn't reach your calendar just now."
      :actions="actions"
      variant="naked"
      size="xl"
    />
    <p role="status" class="text-center text-sm text-muted">
      <template v-if="stillFailing">Still can't reach your calendar.</template>
    </p>
  </div>
</template>
