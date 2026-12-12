<script setup lang="ts">
import { InboxActionList } from '#components'
</script>

<template>
  <Stories title="Inbox/Action List" :component="InboxActionList">
    <Story title="Standard">
      <InboxActionList class="max-w-96" />
    </Story>
    <Story title="Busy">
      <InboxActionList class="max-w-96" busy />
    </Story>
    <Story title="Waiting For Mark As Handled">
      <InboxActionList class="max-w-96" busy pending="handled" />
    </Story>
  </Stories>
</template>
