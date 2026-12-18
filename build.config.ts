import { defineBuildConfig } from 'unbuild'

// The anchor check is a plain Node entry next to the module: no Nuxt, no Vue.
export default defineBuildConfig({
  entries: [
    { input: 'src/check', name: 'check' },
  ],
  externals: ['vue', 'nuxt', '#imports', '#app', 'playwright-core'],
})
