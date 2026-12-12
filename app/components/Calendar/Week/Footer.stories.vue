<script setup lang="ts">
import { CalendarWeekFooter } from '#components'
</script>

<template>
  <Stories title="Calendar/Week Footer" :component="CalendarWeekFooter">
    <Story title="More In Later Weeks">
      <CalendarWeekFooter class="max-w-3xl p-6" />
    </Story>
  </Stories>
</template>
