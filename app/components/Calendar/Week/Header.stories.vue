<script setup lang="ts">
import { CalendarWeekHeader } from '#components'
</script>

<template>
  <Stories title="Calendar/Week Header" :component="CalendarWeekHeader">
    <Story title="This Week">
      <CalendarWeekHeader class="max-w-3xl p-6" monday="2026-11-16" current />
    </Story>
    <Story title="Another Week">
      <CalendarWeekHeader class="max-w-3xl p-6" monday="2026-11-30" />
    </Story>
    <Story title="Across The Year">
      <CalendarWeekHeader class="max-w-3xl p-6" monday="2026-12-28" />
    </Story>
    <Story title="Before The Week Is Known">
      <CalendarWeekHeader class="max-w-3xl p-6" />
    </Story>
  </Stories>
</template>
