<script setup lang="ts">
import { InboxParticipantAvatar } from '#components'
import inboxBuilders from '~/data/inbox-builders'

const lena = inboxBuilders.participant('Lena Hartmann')
const { mailboxOwner } = inboxBuilders
</script>

<template>
  <Stories title="Inbox/Participant Avatar" :component="InboxParticipantAvatar">
    <Story title="Someone Else">
      <div class="flex items-center gap-3 p-4">
        <InboxParticipantAvatar :participant="lena" size="xs" />
        <InboxParticipantAvatar :participant="lena" />
        <InboxParticipantAvatar :participant="lena" size="2xl" />
      </div>
    </Story>
    <Story title="Current User">
      <div class="flex items-center gap-3 p-4">
        <InboxParticipantAvatar :participant="mailboxOwner" size="xs" />
        <InboxParticipantAvatar :participant="mailboxOwner" />
        <InboxParticipantAvatar :participant="mailboxOwner" size="2xl" />
      </div>
    </Story>
  </Stories>
</template>
