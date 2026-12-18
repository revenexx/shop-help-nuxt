import type {
  HelpArticle, HelpMy, HelpProgressEntry, HelpSearchItem, HelpTour, HelpTourState, ShopHelpAdapter,
} from '../src/runtime/types'

/**
 * A stand-in for the host's server: everything the help asks for, from memory
 * and the browser's storage. Nothing here leaves the page.
 */
const read = <T>(key: string, fallback: T): T => JSON.parse(localStorage.getItem(`demo:${key}`) ?? 'null') ?? fallback
const write = (key: string, value: unknown) => localStorage.setItem(`demo:${key}`, JSON.stringify(value))

export const demo = {
  get signedIn() { return read('signedIn', false) },
  set signedIn(value) { write('signedIn', value) },
  /** Load pages in full during a tour, as a host without client navigation does. */
  get fullLoads() { return read('fullLoads', false) },
  set fullLoads(value) { write('fullLoads', value) },
  /** Make the detail page take three seconds. */
  get slow() { return read('slow', false) },
  get entries() { return read<HelpProgressEntry[]>('entries', []) },
  get missing() { return read<string[]>('missing', []) },
  reset: () => Object.keys(localStorage).filter(key => key.startsWith('demo:') || key.startsWith('shop-help:')).forEach(key => localStorage.removeItem(key)),
}

type Text = { de: string, en: string }
const t = (text: Text, lang: string) => text[lang as 'de' | 'en'] ?? text.en

const articles: { key: string, title: Text, body: Text, pages: string[], tour: string | null }[] = [
  {
    key: 'direct-order', pages: ['quick-order'], tour: 'quick-order',
    title: { de: 'Mit Artikelnummern bestellen', en: 'Order by article number' },
    body: {
      de: 'Sie kennen die Artikelnummer? Dann geht es ohne Suche.\n\n- Nummer eintragen\n- Menge wählen\n- In den Warenkorb legen\n\n<b>Markup</b> bleibt Text.',
      en: 'You know the article number? Then you do not have to search.\n\n- Enter the number\n- Choose a quantity\n- Add it to the cart\n\n<b>Markup</b> stays text.',
    },
  },
  {
    key: 'returns', pages: ['home'], tour: null,
    title: { de: 'Rücksendung anmelden', en: 'Return goods' },
    body: { de: 'Öffnen Sie die Bestellung und wählen Sie die Positionen.', en: 'Open the order and choose the lines.' },
  },
  {
    key: 'addresses', pages: ['cart'], tour: null,
    title: { de: 'Lieferadressen pflegen', en: 'Manage delivery addresses' },
    body: { de: 'Unter Konto finden Sie alle Adressen.', en: 'All addresses are in your account.' },
  },
]

const step = (position: number, anchor: string, path: string | null, title: Text, body: Text, lang: string, placement: HelpTour['steps'][number]['placement'] = 'auto') =>
  ({ id: `${anchor}-${position}`, position, anchor, path, title: t(title, lang), body: t(body, lang), placement })

function tours(lang: string): (HelpTour & { pages: string[], guests: boolean, draft?: string })[] {
  return [
    {
      key: 'quick-order', pages: ['quick-order'], guests: false, preview: false, start_path: '/quick-order', duration_seconds: 45,
      title: t({ de: 'Schnell bestellen', en: 'Order quickly' }, lang), summary: t({ de: 'Von der Nummer in den Warenkorb', en: 'From the number to the cart' }, lang),
      steps: [
        step(1, 'quick-order.sku', '/quick-order', { de: 'Artikelnummer', en: 'Article number' }, { de: 'Tragen Sie hier die Nummer ein.', en: 'Enter the number here.' }, lang),
        step(2, 'quick-order.gone', null, { de: 'Gibt es nicht', en: 'Not there' }, { de: 'Dieser Anker fehlt.', en: 'This anchor is missing.' }, lang),
        step(3, 'quick-order.add', null, { de: 'Hinzufügen', en: 'Add' }, { de: 'Legt alles in den Warenkorb:\n\n- mit Menge\n- mit Preis', en: 'Puts everything into the cart:\n\n- with quantity\n- with price' }, lang, 'right'),
        step(4, 'cart.items', '/cart', { de: 'Warenkorb', en: 'Cart' }, { de: 'Hier prüfen Sie Ihre Positionen.', en: 'Check your lines here.' }, lang),
        step(5, 'cart.checkout', null, { de: 'Zur Kasse', en: 'Checkout' }, { de: 'Von hier geht es zur Bestellung.', en: 'This takes you to the order.' }, lang, 'top'),
      ],
    },
    {
      key: 'find-products', pages: ['home'], guests: true, preview: false, start_path: '/', duration_seconds: 90,
      title: t({ de: 'Produkte finden', en: 'Find products' }, lang), summary: t({ de: 'Suchen und stöbern', en: 'Search and browse' }, lang),
      steps: [
        step(1, 'search.input', null, { de: 'Suche', en: 'Search' }, { de: 'Name, Nummer oder Hersteller.', en: 'Name, number or manufacturer.' }, lang),
        step(2, 'home.offers', '/', { de: 'Angebote', en: 'Offers' }, { de: 'Was gerade günstig ist.', en: 'What is on offer.' }, lang),
      ],
    },
    {
      key: 'rows', pages: ['list'], guests: true, preview: false, start_path: '/list', duration_seconds: 30,
      title: t({ de: 'Einen Kunden öffnen', en: 'Open a customer' }, lang), summary: t({ de: 'Zum Mitmachen', en: 'Hands on' }, lang),
      steps: [
        { ...step(1, 'list.rows', '/list', { de: 'Kunden', en: 'Customers' }, { de: 'Öffnen Sie einen.', en: 'Open one of them.' }, lang), advance: 'click' },
        step(2, 'detail.title', null, { de: 'Der Kunde', en: 'The customer' }, { de: 'Alles auf einen Blick.', en: 'All at a glance.' }, lang),
        step(3, 'detail.notes', null, { de: 'Notizen', en: 'Notes' }, { de: 'Für das nächste Gespräch.', en: 'For the next talk.' }, lang),
      ],
    },
    {
      key: 'last-click', pages: [], guests: true, preview: false, start_path: '/list', duration_seconds: null,
      title: t({ de: 'Mit einem Klick fertig', en: 'Done with a click' }, lang), summary: '',
      steps: [{ ...step(1, 'list.rows', null, { de: 'Kunden', en: 'Customers' }, { de: '', en: '' }, lang), advance: 'click' }],
    },
    {
      key: 'far-down', pages: [], guests: true, preview: false, start_path: '/', duration_seconds: null,
      title: t({ de: 'Weit unten', en: 'Far down' }, lang), summary: '',
      steps: [
        step(1, 'home.offers', null, { de: 'Angebote', en: 'Offers' }, { de: '', en: '' }, lang),
        step(2, 'cart.checkout', '/cart', { de: 'Zur Kasse', en: 'Checkout' }, { de: '', en: '' }, lang),
      ],
    },
    {
      key: 'broken', pages: [], guests: true, preview: false, start_path: '/', duration_seconds: null,
      title: t({ de: 'Tour ohne Anker', en: 'Tour without anchors' }, lang), summary: '',
      steps: [step(1, 'nowhere.at-all', null, { de: 'Fehlt', en: 'Missing' }, { de: '', en: '' }, lang)],
    },
    {
      key: 'draft', pages: [], guests: true, draft: 'secret-draft', preview: true, start_path: '/', duration_seconds: null,
      title: t({ de: 'Entwurf', en: 'Draft' }, lang), summary: '',
      steps: [step(1, 'home.offers', null, { de: 'Entwurf', en: 'Draft' }, { de: 'Nur mit Token.', en: 'Only with a token.' }, lang)],
    },
  ]
}

const pause = () => new Promise(resolve => setTimeout(resolve, 30))
const done = (kind: string, ref: string) => demo.entries.some(entry => entry.kind === kind && entry.ref === ref && ['completed', 'dismissed'].includes(entry.state))
const mayRead = (tour: ReturnType<typeof tours>[number]) => (tour.guests || demo.signedIn) && !tour.draft

export function createDemoAdapter(host: { lang: () => string, page: () => string | null }): ShopHelpAdapter {
  return {
    lang: host.lang,
    currentPage: host.page,
    // Without it the module uses the Nuxt router.
    ...(demo.fullLoads ? { navigate: (path: string) => window.location.assign(path) } : {}),
    async load({ surface, lang }): Promise<HelpMy> {
      await pause()
      const signedIn = demo.signedIn
      const items = [
        { id: 'order', title: t({ de: 'Schnell bestellen', en: 'Order quickly' }, lang), done: done('tour', 'quick-order'), tour: 'quick-order', path: '/quick-order', duration_seconds: 45, manual: false },
        { id: 'account', title: t({ de: 'Warenkorb ansehen', en: 'Look at the cart' }, lang), done: true, tour: null, path: '/cart', duration_seconds: null, manual: false },
        { id: 'colleagues', title: t({ de: 'Kollegen Bescheid geben', en: 'Tell your colleagues' }, lang), done: done('item', 'colleagues'), tour: null, path: '/other', duration_seconds: null, manual: true },
      ]
      const count = items.filter(item => item.done).length
      return {
        surface, audience: signedIn ? 'contact' : 'guest', visible: true,
        welcome: { enabled: signedIn, seen: done('welcome', 'welcome') },
        checklist: signedIn ? { key: 'start', title: t({ de: 'Ihr Start', en: 'Getting started' }, lang), done: count, total: items.length, completed: count === items.length, items } : null,
        articles: articles.map(({ key, title, pages }) => ({ key, title: t(title, lang), pages })),
        tours: tours(lang).filter(mayRead).map(({ key, title, summary, duration_seconds, steps, pages, start_path }) => ({
          key, title, summary, duration_seconds, step_count: steps.length, pages, start_path,
          state: (demo.entries.filter(entry => entry.kind === 'tour' && entry.ref === key).at(-1)?.state ?? null) as HelpTourState | null,
        })),
        contact: { name: 'Service', phone: '+49 30 000000', email: 'service@example.com' },
        request_form: 'contact',
      }
    },
    async search(q, { lang }) {
      await pause()
      const hit = (text: string) => text.toLowerCase().includes(q.toLowerCase())
      return [
        ...articles.filter(one => hit(t(one.title, lang) + t(one.body, lang))).map(one => ({ type: 'article', key: one.key, title: t(one.title, lang), excerpt: t(one.body, lang).split('\n')[0]! }) satisfies HelpSearchItem),
        ...tours(lang).filter(one => mayRead(one) && hit(one.title + one.summary)).map(one => ({ type: 'tour', key: one.key, title: one.title, excerpt: one.summary }) satisfies HelpSearchItem),
      ]
    },
    async article(key, { lang }): Promise<HelpArticle | null> {
      await pause()
      const one = articles.find(article => article.key === key)
      return one ? { ...one, title: t(one.title, lang), body: t(one.body, lang) } : null
    },
    async tour(key, { lang, preview }) {
      await pause()
      return tours(lang).find(one => one.key === key && (one.draft ? one.draft === preview : mayRead(one))) ?? null
    },
    async progress(entry) {
      write('entries', [...demo.entries, entry])
      return { stored: demo.signedIn }
    },
    async salesContact() {
      await pause()
      return demo.signedIn ? { name: 'Kim Example', role: 'Sales', phone: '+49 30 111111', email: null, photo_url: null } : null
    },
    async submitRequest(request) {
      write('request', request)
    },
    onMissingAnchor: info => write('missing', [...demo.missing, `${info.tour}:${info.step}:${info.anchor}`]),
  }
}
