import { defineNuxtPlugin, navigateTo, useRouter, useRuntimeConfig, useState } from '#imports'
import type { Plugin } from '#app'
import { createShopHelp, SHOP_HELP, type ShopHelpManager } from './help'
import type { HelpMy, ShopHelpPublicOptions } from './types'

/**
 * Creates the help for this app. It stays silent until the host passes its
 * adapter with `provideShopHelp()`, and reads in the browser only, once the
 * page is there. Nothing of it delays the first HTML.
 */
const plugin: Plugin<{ shopHelp: ShopHelpManager }> = defineNuxtPlugin({
  name: 'shop-help',
  enforce: 'pre',
  setup(nuxtApp) {
    const router = useRouter()
    const help = createShopHelp({
      options: useRuntimeConfig().public.shopHelp as unknown as ShopHelpPublicOptions,
      my: useState<HelpMy | null>('shop-help-my', () => null),
      locale: () => (nuxtApp.$i18n as { locale?: { value?: string } } | undefined)?.locale?.value,
      navigate: path => nuxtApp.runWithContext(() => navigateTo(path)),
      path: () => router.currentRoute.value.path,
      address: () => router.currentRoute.value.fullPath,
      rewriteAddress: rewrite => router.replace(rewrite(router.currentRoute.value.fullPath)),
    })
    nuxtApp.vueApp.provide(SHOP_HELP, help)

    if (import.meta.client) {
      // Not while the page hydrates: an async page is still the server's HTML
      // then, and a change of address or a highlight would get in its way.
      let mounted = false
      const start = () => {
        if (mounted && !nuxtApp.isHydrating) void help.start()
      }
      nuxtApp.hook('app:mounted', () => {
        mounted = true
        start()
      })
      nuxtApp.hook('app:suspense:resolve', () => {
        // Nuxt says so just before its own components have settled.
        setTimeout(start)
      })
      nuxtApp.hook('shop-help:adapter', start)

      const { runner } = help
      let fallback: ReturnType<typeof setTimeout> | undefined
      const arrived = () => {
        clearTimeout(fallback)
        runner.arrived()
      }
      const stayed = () => {
        clearTimeout(fallback)
        runner.stayed()
      }
      router.beforeEach((to, from) => {
        if (to.path !== from.path) runner.departing()
      })
      router.onError(stayed)
      router.afterEach((to, from, failure) => {
        if (failure) return stayed()
        runner.leaving()
        // An app without <NuxtPage> never reports a page.
        clearTimeout(fallback)
        if (to.path !== from.path) fallback = setTimeout(arrived, 2000)
      })
      // It does, however long the page takes to load its data.
      nuxtApp.hook('page:start', () => clearTimeout(fallback))
      nuxtApp.hook('page:finish', arrived)
    }

    return { provide: { shopHelp: help } }
  },
})

export default plugin
