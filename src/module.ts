import { addComponent, addImports, addPlugin, createResolver, defineNuxtModule } from '@nuxt/kit'
import { defu } from 'defu'
import type { ShopHelpManager } from './runtime/help'
import type { HelpLang, HelpSurface, ShopHelpLabels } from './runtime/types'

export type * from './runtime/types'

export interface ModuleOptions {
  /** false: nothing is read and nothing is drawn; the components stay registered and empty. Default true. */
  enabled: boolean
  /** The surface the host is, unless the adapter names one. Default `shop`. */
  surface: HelpSurface
  /** Register the components. Default true. */
  components: boolean
  /** Put in front of the component names: `Rx` makes `<RxShopHelp>`. Default none. */
  prefix: string
  /** Add the stylesheet. With false, import `@revenexx/shop-help-nuxt/styles.css` yourself. Default true. */
  css: boolean
  /** The query parameter that starts a tour. Default `tour`. */
  tourParam: string
  /** The query parameter that carries the token of a draft. Default `tour_preview`. */
  previewParam: string
  /** The query parameter that says whether the tour counts in a session opened for a buyer. Default `tour_counts`. */
  countsParam: string
  /** How long a step waits for its element after a page change, in milliseconds. Default 8000. */
  anchorTimeout: number
  /** How long a tour from a link waits for the sign-in, in minutes. Default 15. */
  pendingMinutes: number
  /** Replaces single built-in texts per language. */
  labels: Partial<Record<HelpLang, Partial<ShopHelpLabels>>>
}

export default defineNuxtModule<ModuleOptions>({
  meta: {
    name: '@revenexx/shop-help-nuxt',
    configKey: 'shopHelp',
    compatibility: { nuxt: '>=4.0.0' },
  },
  defaults: {
    enabled: true,
    surface: 'shop',
    components: true,
    prefix: '',
    css: true,
    tourParam: 'tour',
    previewParam: 'tour_preview',
    countsParam: 'tour_counts',
    anchorTimeout: 8000,
    pendingMinutes: 15,
    labels: {},
  },
  setup(options, nuxt) {
    const { resolve } = createResolver(import.meta.url)
    const { components, prefix, css, ...shared } = options

    nuxt.options.runtimeConfig.public.shopHelp = defu(nuxt.options.runtimeConfig.public.shopHelp as object, shared)

    // First in the list, so the theme's own rules come later and win.
    if (css) nuxt.options.css.unshift(resolve('./runtime/styles.css'))
    // Loaded with the first step: told in advance, the dev server does not reload the page for it.
    if (import.meta.url.includes('/node_modules/')) {
      const optimize = nuxt.options.vite.optimizeDeps ??= {}
      optimize.include = [...optimize.include ?? [], '@revenexx/shop-help-nuxt > driver.js']
    }
    addPlugin({ src: resolve('./runtime/plugin'), mode: 'all' })
    for (const name of ['provideShopHelp', 'useShopHelp', 'setHelpPage']) {
      addImports({ name, from: resolve('./runtime/composables/shopHelp') })
    }
    if (components) {
      for (const name of ['ShopHelp', 'ShopHelpChecklist', 'ShopHelpWelcome']) {
        addComponent({ name: prefix + name, filePath: resolve(`./runtime/components/${name}.vue`) })
      }
    }
  },
})

declare module '#app' {
  interface NuxtApp {
    $shopHelp: ShopHelpManager
  }
  interface RuntimeNuxtHooks {
    'shop-help:adapter': () => void
  }
}
