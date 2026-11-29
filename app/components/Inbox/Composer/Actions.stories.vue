<script setup lang="ts">
import { InboxComposerActions } from '#components'
</script>

<template>
  <Stories title="Inbox/Composer Actions" :component="InboxComposerActions">
    <Story title="Ready">
      <InboxComposerActions
        class="max-w-96"
        label="Send reply"
        can-submit
        hint="Sending resolves this message."
      />
    </Story>
    <Story title="Nothing To Send">
      <InboxComposerActions
        class="max-w-96"
        label="Forward"
        :can-submit="false"
        hint="Forwarding resolves this message."
      />
    </Story>
    <Story title="Sending">
      <InboxComposerActions
        class="max-w-96"
        label="Send reply"
        can-submit
        busy
        hint="Sending resolves this message."
      />
    </Story>
  </Stories>
</template>
