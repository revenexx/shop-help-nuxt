<script setup lang="ts">
import { demo } from './demo'

const lang = useState('lang', () => 'en')
const help = useShopHelp()
const signedIn = ref(false)
const fullLoads = ref(false)
onMounted(() => {
  signedIn.value = demo.signedIn
  fullLoads.value = demo.fullLoads
})
async function sign(on: boolean) {
  demo.signedIn = signedIn.value = on
  await help.reload()
}
function switchLoads() {
  demo.fullLoads = fullLoads.value
  location.reload()
}
function reset() {
  demo.reset()
  location.assign('/')
}
</script>

<template>
  <div class="app">
    <header>
      <nav>
        <NuxtLink to="/">Home</NuxtLink>
        <NuxtLink to="/quick-order">Quick order</NuxtLink>
        <NuxtLink to="/cart">Cart</NuxtLink>
        <NuxtLink to="/list">List</NuxtLink>
        <NuxtLink to="/other">Other</NuxtLink>
      </nav>
      <!-- The first of two: the folded one for small screens must not be chosen. -->
      <input data-tour="search.input" class="folded" aria-label="Folded search">
      <input data-tour="search.input" type="search" aria-label="Search products" placeholder="Search products">
      <button id="sign" @click="sign(!signedIn)">{{ signedIn ? 'Sign out' : 'Sign in' }}</button>
      <button id="lang" @click="lang = lang === 'de' ? 'en' : 'de'">{{ lang }}</button>
      <label><input v-model="fullLoads" type="checkbox" @change="switchLoads"> Full page loads</label>
      <button id="reset" @click="reset">Reset</button>
    </header>
    <main><NuxtPage /></main>
    <ShopHelp />
    <ShopHelpWelcome tour="quick-order" />
  </div>
</template>

<style>
body { margin: 0; font: 16px/1.5 system-ui, sans-serif; }
header, nav { display: flex; flex-wrap: wrap; gap: 0.75rem; align-items: center; }
header { padding: 0.75rem 1rem; border-bottom: 1px solid #ddd; }
main { max-width: 60rem; margin: 0 auto; padding: 1rem; }
.folded { display: none; }
</style>
