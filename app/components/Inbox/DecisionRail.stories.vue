<script setup lang="ts">
import { InboxDecisionRail } from '#components'
import inboxBuilders from '~/data/inbox-builders'

const vendorReview = inboxBuilders.storyItem('thread-vendor-review')
const offsite = inboxBuilders.storyItem('thread-offsite-venue')
const newsletter = inboxBuilders.storyItem('thread-newsletter')
const unranked = { ...vendorReview, suggestions: [], assisted: false }
</script>

<template>
  <Stories title="Inbox/Decision Rail" :component="InboxDecisionRail">
    <Story title="Decide">
      <InboxDecisionRail class="max-w-96" :item="vendorReview" />
    </Story>
    <Story title="Decide Mark as Handled">
      <InboxDecisionRail class="max-w-96" :item="newsletter" />
    </Story>
    <Story title="Decide Without Suggestions">
      <InboxDecisionRail class="max-w-96" :item="unranked" />
    </Story>
    <Story title="Decide While Busy">
      <InboxDecisionRail class="max-w-96" :item="vendorReview" busy />
    </Story>
    <Story title="Reply With Follow-up Task">
      <InboxDecisionRail
        class="max-w-96"
        :item="vendorReview"
        mode="reply"
        chosen-suggestion-id="vendor-review-confirm"
      />
    </Story>
    <Story title="Reply Without Follow-up Task">
      <InboxDecisionRail
        class="max-w-96"
        :item="offsite"
        mode="reply"
        chosen-suggestion-id="offsite-book"
      />
    </Story>
    <Story title="Manual Reply">
      <InboxDecisionRail class="max-w-96" :item="offsite" mode="reply" />
    </Story>
    <Story title="Forward">
      <InboxDecisionRail class="max-w-96" :item="vendorReview" mode="delegate" />
    </Story>
  </Stories>
</template>
