<script setup lang="ts">
import { demo } from '../../demo'

// Slow both ways: the router waits for this page, and after a page load its data comes late.
const loaded = !useNuxtApp().isHydrating && import.meta.client
const ready = ref(loaded)
const wait = () => new Promise(resolve => setTimeout(resolve, demo.slow ? 3000 : 0))
onMounted(async () => {
  if (loaded) return
  await wait()
  ready.value = true
})
if (loaded) await wait()
</script>

<template>
  <div>
    <h1>Detail {{ $route.params.id }}</h1>
    <template v-if="ready">
      <p data-tour="detail.title">The customer</p>
      <p data-tour="detail.notes">Notes</p>
    </template>
  </div>
</template>
