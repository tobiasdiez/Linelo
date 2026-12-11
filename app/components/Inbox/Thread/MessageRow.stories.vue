<script setup lang="ts">
import { InboxMessageView, InboxThreadMessageRow, UCard, UCollapsible } from '#components'
import inboxBuilders from '~/data/inbox-builders'

const fromLena = inboxBuilders.storyMessage('thread-vendor-review', 0)
const fromMe = inboxBuilders.storyMessage('thread-vendor-review', 1)
</script>

<template>
  <Stories title="Inbox/Thread Message Row" :component="InboxThreadMessageRow">
    <Story title="Collapsed">
      <UCard variant="flush" class="max-w-2xl">
        <UCollapsible class="border-b border-default">
          <InboxThreadMessageRow :message="fromLena" />
          <template #content>
            <InboxMessageView :message="fromLena" />
          </template>
        </UCollapsible>
      </UCard>
    </Story>
    <Story title="Expanded">
      <UCard variant="flush" class="max-w-2xl">
        <UCollapsible default-open class="border-b border-default">
          <InboxThreadMessageRow :message="fromMe" />
          <template #content>
            <InboxMessageView :message="fromMe" />
          </template>
        </UCollapsible>
      </UCard>
    </Story>
  </Stories>
</template>
