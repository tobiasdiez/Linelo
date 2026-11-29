<script setup lang="ts">
import { InboxWhyShownHint } from '#components'
import inboxBuilders from '~/data/inbox-builders'

const { whyShown } = inboxBuilders.storyItem('thread-vendor-review')
</script>

<template>
  <Stories title="Inbox/Why Shown Hint" :component="InboxWhyShownHint">
    <Story title="Standard">
      <p class="flex items-center gap-1 p-4 text-xs text-muted">
        3 messages · Lena Hartmann, you, Priya Nair
        <InboxWhyShownHint :text="whyShown" />
      </p>
    </Story>
  </Stories>
</template>
