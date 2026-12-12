<script setup lang="ts">
import { AppLogo } from '#components'
</script>

<template>
  <Stories title="App Logo" :component="AppLogo">
    <Story title="Standard">
      <AppLogo />
    </Story>
  </Stories>
</template>
