import { getCurrentScope, inject, onScopeDispose, readonly } from 'vue'
import { SHOP_HELP, type ShopHelpManager } from '../help'
import type { ShopHelpAdapter } from '../types'

function manager(): ShopHelpManager {
  const help = inject(SHOP_HELP, null)
  if (!help) throw new Error('[shop-help] needs the @revenexx/shop-help-nuxt module')
  return help
}

/**
 * Connects the help to the host's data. Called once, in a plugin:
 *
 *   export default defineNuxtPlugin((nuxtApp) => {
 *     provideShopHelp(nuxtApp, { load: …, search: …, article: …, tour: …, progress: … })
 *   })
 */
export function provideShopHelp(nuxtApp: object, adapter: ShopHelpAdapter): void {
  const app = nuxtApp as { $shopHelp?: ShopHelpManager, callHook?: (name: 'shop-help:adapter') => unknown }
  if (!app.$shopHelp) throw new Error('[shop-help] provideShopHelp() needs the @revenexx/shop-help-nuxt module')
  app.$shopHelp.setAdapter(adapter)
  void app.callHook?.('shop-help:adapter')
}

/** Everything the components use, for a host that draws its own. Call it in `setup`. */
export function useShopHelp() {
  const help = manager()
  return {
    /** The latest answer of `load`; null: none yet, or no help for this person. */
    my: help.my,
    visible: help.visible,
    loading: readonly(help.loading),
    error: help.error,
    lang: help.lang,
    labels: help.labels,
    /** The current page key. */
    page: help.page,
    /** The start checklist, null once completed, hidden or not offered. */
    checklist: help.checklist,
    welcomeOpen: help.welcomeOpen,
    isOpen: readonly(help.isOpen),
    /** The tour on screen, or null. */
    running: readonly(help.running),
    notice: readonly(help.notice),
    reload: help.reload,
    open: help.open,
    close: help.close,
    toggle: () => help.isOpen.value ? help.close() : help.open(),
    startTour: help.startTour,
    stopTour: help.stopTour,
    rememberTour: help.rememberTour,
    search: help.search,
    article: help.article,
    completeItem: help.completeItem,
    hideChecklist: help.hideChecklist,
    dismissWelcome: help.dismissWelcome,
    setHelpPage: (key: string | null) => {
      help.ownPage.value = key
    },
  }
}

/**
 * Names the page on screen, so the help can show what fits it. Called in a
 * page's `setup`, the name goes when the page does.
 */
export function setHelpPage(key: string | null): void {
  const { ownPage } = manager()
  ownPage.value = key
  if (getCurrentScope()) {
    onScopeDispose(() => {
      if (ownPage.value === key) ownPage.value = null
    })
  }
}
