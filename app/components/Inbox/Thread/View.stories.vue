<script setup lang="ts">
import { InboxThreadView } from '#components'
import inboxBuilders from '~/data/inbox-builders'

const vendorReview = inboxBuilders.storyItem('thread-vendor-review')
const newsletter = inboxBuilders.storyItem('thread-newsletter')
</script>

<template>
  <Stories title="Inbox/Thread View" :component="InboxThreadView">
    <Story title="Thread">
      <InboxThreadView
        class="max-w-3xl p-6"
        :thread="vendorReview.thread"
        :why-shown="vendorReview.whyShown"
      />
    </Story>
    <Story title="Single Message">
      <InboxThreadView
        class="max-w-3xl p-6"
        :thread="newsletter.thread"
        :why-shown="newsletter.whyShown"
      />
    </Story>
  </Stories>
</template>
