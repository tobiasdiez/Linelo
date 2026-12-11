<script setup lang="ts">
import { InboxRailHeading } from '#components'
</script>

<template>
  <Stories title="Inbox/Rail Heading" :component="InboxRailHeading">
    <Story title="Plain">
      <InboxRailHeading class="p-4">Decide</InboxRailHeading>
    </Story>
    <Story title="AI-assisted">
      <InboxRailHeading class="p-4" ai>Suggested</InboxRailHeading>
    </Story>
  </Stories>
</template>
