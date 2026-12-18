import { createDemoAdapter } from '../demo'

/** This is all a host does: hand over an adapter. A real one calls its own server routes. */
export default defineNuxtPlugin((nuxtApp) => {
  const router = useRouter()
  const lang = useState('lang', () => 'en')
  const pages: Record<string, string> = { '/': 'home', '/quick-order': 'quick-order', '/list': 'list' }
  provideShopHelp(nuxtApp, createDemoAdapter({
    lang: () => lang.value,
    page: () => pages[router.currentRoute.value.path] ?? null,
  }))
})
