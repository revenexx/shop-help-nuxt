<script setup lang="ts">
import { demo } from '../demo'

const external = ref(false)
onMounted(() => { external.value = demo.fullLoads })
</script>

<template>
  <div>
    <h1>List</h1>
    <ul data-tour="list.rows">
      <li v-for="id in 3" :key="id"><NuxtLink :to="`/detail/${id}?tab=notes`" :external="external">Customer {{ id }}</NuxtLink></li>
    </ul>
  </div>
</template>
