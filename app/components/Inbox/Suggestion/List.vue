<script setup lang="ts">
import type { Suggestion } from '#shared/api/inbox'

const {
  suggestions,
  assisted = false,
  busy = false,
  pending = undefined,
} = defineProps<{
  suggestions: Suggestion[]
  /** A model contributed (`QueueItem.assisted`): the heading carries the AI badge. */
  assisted?: boolean
  /** Blocks the suggestions, and their number keys, while an action is being carried out. */
  busy?: boolean
  /** The id of the suggestion being carried out, shown with a spinner. */
  pending?: string
}>()

const emit = defineEmits<{
  choose: [suggestion: Suggestion]
}>()

const headingId = useId()
const cards = useFocusRegistry<string>()

function focusSuggestion(id: string): void {
  cards.focus(id)
}

function choose(suggestion: Suggestion): void {
  if (!busy) {
    emit('choose', suggestion)
  }
}

// Keys 1 to 3 pick the suggestion at that position; `choose` ignores them while busy
defineShortcuts(
  computed(() =>
    Object.fromEntries(
      suggestions.map((suggestion, index) => [
        String(index + 1),
        shortcut(() => choose(suggestion)),
      ]),
    ),
  ),
)

defineExpose({ focusSuggestion })
</script>

<template>
  <section :aria-labelledby="headingId">
    <InboxRailHeading :heading-id="headingId" :ai="assisted">Suggested</InboxRailHeading>
    <ul class="space-y-2">
      <li v-for="(suggestion, index) in suggestions" :key="suggestion.id">
        <InboxSuggestionCard
          :ref="card => cards.register(suggestion.id, card)"
          :suggestion="suggestion"
          :position="index + 1"
          :disabled="busy"
          :pending="pending === suggestion.id"
          @click="choose(suggestion)"
        />
      </li>
    </ul>
  </section>
</template>
