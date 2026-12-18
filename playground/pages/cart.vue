<script setup lang="ts">
// Names the page itself instead of leaving it to the adapter.
setHelpPage('cart')

// The lines arrive late, as they do from a server.
const lines = ref<string[]>([])
onMounted(() => setTimeout(() => {
  lines.value = ['Cable 3x1.5', 'Socket', 'Switch']
}, 400))
</script>

<template>
  <div>
    <h1>Cart</h1>
    <ul v-if="lines.length" data-tour="cart.items">
      <li v-for="line in lines" :key="line">{{ line }}</li>
    </ul>
    <div style="height: 120vh" />
    <button data-tour="cart.checkout">Checkout</button>
  </div>
</template>
