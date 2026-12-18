<script setup lang="ts">
// Still the server's HTML for a second after the app is there.
if (import.meta.client && useNuxtApp().isHydrating) await new Promise(resolve => setTimeout(resolve, 1000))
</script>

<template>
  <div>
    <h1>Hydrating</h1>
    <p data-tour="home.offers">{{ $route.query.keep }}</p>
  </div>
</template>
