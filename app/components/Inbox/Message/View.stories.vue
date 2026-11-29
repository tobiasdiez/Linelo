<script setup lang="ts">
import { InboxMessageView, UCard } from '#components'
import inboxBuilders from '~/data/inbox-builders'

const withAttachment = inboxBuilders.storyMessage('thread-vendor-review')
const short = inboxBuilders.storyMessage('thread-staging')
const longLink = inboxBuilders.storyMessage('thread-delivery')
const noText = inboxBuilders.storyMessage('thread-scan')
const noAddress = inboxBuilders.message({
  from: { name: 'Unknown sender', email: '' },
  body: 'Sent from a system that did not give its address.',
})
</script>

<template>
  <Stories title="Inbox/Message View" :component="InboxMessageView">
    <Story title="With Attachment">
      <UCard variant="flush" class="max-w-2xl">
        <InboxMessageView :message="withAttachment" />
      </UCard>
    </Story>
    <Story title="Short">
      <UCard variant="flush" class="max-w-2xl">
        <InboxMessageView :message="short" />
      </UCard>
    </Story>
    <Story title="Long Link">
      <UCard variant="flush" class="max-w-md">
        <InboxMessageView :message="longLink" />
      </UCard>
    </Story>
    <Story title="No Text">
      <UCard variant="flush" class="max-w-2xl">
        <InboxMessageView :message="noText" />
      </UCard>
    </Story>
    <Story title="Sender Without Address">
      <UCard variant="flush" class="max-w-2xl">
        <InboxMessageView :message="noAddress" />
      </UCard>
    </Story>
  </Stories>
</template>
