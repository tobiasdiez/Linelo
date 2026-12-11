<script setup lang="ts">
import { InboxSuggestionList } from '#components'
import inboxBuilders from '~/data/inbox-builders'

const vendorReview = inboxBuilders.storyItem('thread-vendor-review')
const newsletter = inboxBuilders.storyItem('thread-newsletter')
</script>

<template>
  <Stories title="Inbox/Suggestion List" :component="InboxSuggestionList">
    <Story title="Three Suggestions">
      <InboxSuggestionList class="max-w-96" :suggestions="vendorReview.suggestions" assisted />
    </Story>
    <Story title="One Suggestion">
      <InboxSuggestionList class="max-w-96" :suggestions="newsletter.suggestions" assisted />
    </Story>
    <Story title="Without the AI Badge">
      <!-- By the rules alone, such as a List-Unsubscribe header: no model contributed -->
      <InboxSuggestionList class="max-w-96" :suggestions="newsletter.suggestions" />
    </Story>
  </Stories>
</template>
