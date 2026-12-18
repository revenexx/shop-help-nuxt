export default defineNuxtConfig({
  modules: ['../src/module'],
  compatibilityDate: '2025-10-01',
  telemetry: false,
  // Shorter than the default, so that the missing steps of the demo do not take long.
  shopHelp: { anchorTimeout: 3000 },
})
