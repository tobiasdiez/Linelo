<script setup lang="ts">
import { CalendarDecisionButtons } from '#components'
</script>

<template>
  <Stories title="Calendar/Decision Buttons" :component="CalendarDecisionButtons">
    <Story title="In The Active Row">
      <CalendarDecisionButtons class="p-6" title="Build night" />
    </Story>
    <Story title="In The Bar">
      <CalendarDecisionButtons class="max-w-md p-6" title="Build night" layout="bar" />
    </Story>
    <Story title="Accepting">
      <CalendarDecisionButtons class="p-6" title="Build night" busy pending="accept" />
    </Story>
  </Stories>
</template>
