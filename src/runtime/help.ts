import { computed, nextTick, ref, shallowRef, watch, type ComputedRef, type InjectionKey, type Ref } from 'vue'
import { readTourLink, samePath, safePath, stripTourLink, type TourLink } from './address'
import { helpLang, resolveLabels } from './labels'
import { createTourRunner } from './runner'
import { createDriverStage, type Stage } from './stage'
import { createStore, type HelpStore } from './store'
import type {
  HelpArticle, HelpContext, HelpLang, HelpMy, HelpProgressEntry, HelpRequest, HelpSalesContact, HelpSearchItem, HelpTour,
  RunningTour, ShopHelpAdapter, ShopHelpLabels, ShopHelpPublicOptions, StartTourOptions, TourEnd,
} from './types'

export const PENDING_KEY = 'shop-help:pending'
export const HIDDEN_KEY = 'shop-help:hidden'

export interface ShopHelpEnv {
  options: ShopHelpPublicOptions
  /** Holds the answer of `load`. In Nuxt a `useState`, so a server-side load reaches the browser. */
  my: Ref<HelpMy | null>
  /** The app's own language, reactive. */
  locale: () => string | null | undefined
  navigate: (path: string) => unknown
  /** The path on screen, without the base of the app. */
  path: () => string
  /** The same with query and hash. */
  address: () => string
  /** Rewrites the address bar without loading the page. */
  rewriteAddress: (rewrite: (address: string) => string) => unknown
  session?: HelpStore
  local?: HelpStore
  stage?: Stage
  find?: (anchor: string) => HTMLElement | null
}

export type ShopHelpManager = ReturnType<typeof createShopHelp>
export const SHOP_HELP: InjectionKey<ShopHelpManager> = Symbol.for('revenexx.shop-help')

/** What the panel shows first. */
export type PanelView = { name: 'home' } | { name: 'article', key: string } | { name: 'request' }

/** A read that answers 404 is a "no", not a failure. */
async function orNull<T>(read: Promise<T>): Promise<T | null> {
  try {
    return (await read) ?? null
  }
  catch (error) {
    const { statusCode, status } = (error ?? {}) as { statusCode?: number, status?: number }
    if (statusCode === 404 || status === 404) return null
    throw error
  }
}

export function createShopHelp(env: ShopHelpEnv) {
  const { options, my } = env
  const session = env.session ?? createStore(() => window.sessionStorage)
  const local = env.local ?? createStore(() => window.localStorage)

  const adapter = shallowRef<ShopHelpAdapter | null>(null)
  const loading = ref(false)
  const error = shallowRef<unknown>(null)
  const isOpen = ref(false)
  const view = shallowRef<PanelView>({ name: 'home' })
  const running = shallowRef<RunningTour | null>(null)
  /** A short message for the person, such as a tour that cannot be shown. */
  const notice = ref('')
  const ownPage = ref<string | null>(null)
  const hiddenChecklists = ref<string[]>([])
  const welcomeFrames = ref(0)
  /** A tour from before a page load is about to go on: no dialog may get in between. */
  const resuming = ref(false)
  let started = false
  let starting = false
  let loadTurn = 0

  const surface = computed(() => adapter.value?.surface ?? options.surface)
  const lang: ComputedRef<HelpLang> = computed(() => helpLang(adapter.value?.lang?.() ?? env.locale()))
  const labels: ComputedRef<ShopHelpLabels> = computed(() => resolveLabels(lang.value, options.labels?.[lang.value], adapter.value?.labels?.()))
  const page = computed(() => ownPage.value ?? adapter.value?.currentPage?.() ?? null)
  const visible = computed(() => options.enabled && my.value?.visible === true)
  const checklist = computed(() => {
    const list = visible.value ? my.value?.checklist : null
    return list && !list.completed && !hiddenChecklists.value.includes(list.key) ? list : null
  })
  const welcomeDue = computed(() => visible.value && my.value!.welcome.enabled && !my.value!.welcome.seen)
  /** A welcome frame is on the page and its dialog is open, or opens as soon as it may. */
  const welcomeOpen = computed(() => welcomeDue.value && welcomeFrames.value > 0 && !running.value && !resuming.value)
  const canRequest = computed(() => visible.value && Boolean(my.value?.request_form))

  const context = (): HelpContext => ({ surface: surface.value, lang: lang.value })
  const acting = () => adapter.value?.acting?.() === true

  // ---- reading

  /** Reads everything again, for example after a sign-in. Only the latest answer counts. */
  async function reload(): Promise<void> {
    const source = adapter.value
    if (!options.enabled || !source) return
    const turn = ++loadTurn
    loading.value = true
    try {
      const answer = await orNull(source.load({ ...context(), acting: acting() }))
      if (turn !== loadTurn) return
      my.value = answer
      error.value = null
    }
    catch (reason) {
      // What is on screen stays; without an earlier answer there is no help.
      if (turn === loadTurn) error.value = reason
    }
    finally {
      if (turn === loadTurn) loading.value = false
    }
    if (turn === loadTurn && started) void startPending()
  }

  async function search(q: string): Promise<HelpSearchItem[]> {
    const text = q.trim()
    if (text.length < 2 || !adapter.value) return []
    const answer = await adapter.value.search(text, context())
    return Array.isArray(answer) ? answer : answer?.items ?? []
  }

  async function article(key: string): Promise<HelpArticle | null> {
    return adapter.value ? orNull(adapter.value.article(key, context())) : null
  }

  async function salesContact(): Promise<HelpSalesContact | null> {
    try {
      return await adapter.value?.salesContact?.() ?? null
    }
    catch {
      return null
    }
  }

  async function submitRequest(request: Omit<HelpRequest, 'form' | 'page'>): Promise<void> {
    const form = my.value?.request_form
    if (!form || !adapter.value?.submitRequest) throw new Error('[shop-help] no request is offered')
    await adapter.value.submitRequest({ ...request, form, page: page.value })
  }

  // ---- writing

  /** True when it was stored. Progress never gets in the person's way: a failure is a "no". */
  async function progress(entry: Omit<HelpProgressEntry, 'surface' | 'acting'>): Promise<boolean> {
    if (!adapter.value) return false
    try {
      const { counts, ...rest } = entry
      const answer = await adapter.value.progress({
        surface: surface.value,
        ...rest,
        ...(acting() ? { acting: true, ...(counts === undefined ? {} : { counts }) } : {}),
      })
      return (answer as { stored?: boolean } | undefined)?.stored !== false
    }
    catch {
      return false
    }
  }

  async function dismissWelcome(): Promise<void> {
    if (!my.value || !welcomeDue.value) return
    my.value = { ...my.value, welcome: { ...my.value.welcome, seen: true } }
    await progress({ kind: 'welcome', ref: 'welcome', state: 'dismissed' })
  }

  /** Ticks an item off by hand. The app only takes it for items that are done by hand. */
  async function completeItem(id: string): Promise<boolean> {
    const stored = await progress({ kind: 'item', ref: id, state: 'completed' })
    if (stored) await reload()
    return stored
  }

  function hideChecklist(hidden = true): void {
    const key = my.value?.checklist?.key
    if (!key) return
    hiddenChecklists.value = [...hiddenChecklists.value.filter(one => one !== key), ...(hidden ? [key] : [])]
    local.set(HIDDEN_KEY, hiddenChecklists.value)
  }

  // ---- tours

  const runner = createTourRunner({
    running,
    store: session,
    stage: env.stage ?? createDriverStage(),
    labels: () => labels.value,
    navigate,
    isCurrentPath: path => adapter.value?.isCurrentPath?.(path) ?? samePath(env.path(), path),
    here: env.path,
    address: env.address,
    revisit: address => env.navigate(address),
    anchorTimeout: options.anchorTimeout,
    ...(env.find ? { find: env.find } : {}),
    onStarted: (key, step, how) => void record(key, 'started', step, how),
    onEnd: async (key, end, step, how) => {
      if (end === 'unavailable') {
        notice.value = labels.value.tourUnavailable
        return
      }
      if (await record(key, end, step, how) && end === 'completed' && my.value?.checklist) await reload()
    },
    onMissing: (tour, step, number) => {
      try {
        adapter.value?.onMissingAnchor?.({ surface: surface.value, tour: tour.key, step: number, anchor: step.anchor, path: step.path, preview: tour.preview })
      }
      catch { /* the hook is the host's, the tour goes on */ }
    },
  })

  async function record(key: string, state: Exclude<TourEnd, 'unavailable'> | 'started', step: number, how: StartTourOptions): Promise<boolean> {
    if (how.preview || running.value?.preview) return false
    const stored = await progress({ kind: 'tour', ref: key, state, step, ...(how.counts === undefined ? {} : { counts: how.counts }) })
    if (stored && my.value) {
      my.value = { ...my.value, tours: my.value.tours.map(tour => tour.key === key && tour.state !== 'completed' ? { ...tour, state } : tour) }
    }
    return stored
  }

  function navigate(path: string): unknown {
    const target = safePath(path)
    if (!target) return undefined
    return adapter.value?.navigate ? adapter.value.navigate(target) : env.navigate(target)
  }

  /** Resolves once no welcome dialog is in the way. */
  function afterWelcome(): Promise<void> {
    if (!welcomeOpen.value) return Promise.resolve()
    return new Promise((resolve) => {
      const unwatch = watch(welcomeOpen, (open) => {
        if (open) return
        unwatch()
        resolve()
      }, { flush: 'sync' })
    })
  }

  /** `unknown`: not readable for this person; `failed`: could not be asked; `busy`: another one is on. */
  async function launch(key: string, how: StartTourOptions, resume = false): Promise<'started' | 'unknown' | 'failed' | 'busy'> {
    if (!options.enabled || !adapter.value || running.value || starting) return 'busy'
    starting = true
    try {
      let tour: HelpTour | null
      try {
        tour = await orNull(adapter.value.tour(key, { ...context(), ...(how.preview ? { preview: how.preview } : {}) }))
      }
      catch {
        return 'failed'
      }
      if (!tour?.steps?.length) return 'unknown'
      const from = resume ? runner.stored() ?? undefined : undefined
      if (!resume) {
        await afterWelcome()
        await nextTick()
      }
      isOpen.value = false
      notice.value = ''
      starting = false
      void runner.begin({ ...tour, steps: [...tour.steps].sort((a, b) => a.position - b.position) }, how, from)
      return 'started'
    }
    finally {
      starting = false
    }
  }

  /**
   * Starts a tour. Answers false when it cannot be started or another one is
   * running: there is never more than one. Waits for an open welcome dialog.
   */
  async function startTour(key: string, how: StartTourOptions = {}): Promise<boolean> {
    const answer = await launch(key, how)
    if (answer === 'unknown' || answer === 'failed') notice.value = labels.value.tourUnavailable
    return answer === 'started'
  }

  /**
   * Keeps a tour for after the sign-in, for `pendingMinutes`. The module does
   * this for links a guest may not read; a host calls it where a redirect
   * would lose the address.
   */
  function rememberTour(key: string, how: StartTourOptions = {}): void {
    session.set(PENDING_KEY, { key, ...how } satisfies TourLink)
  }

  async function startPending(): Promise<void> {
    const link = session.get<TourLink>(PENDING_KEY, options.pendingMinutes * 60_000)
    if (!link || running.value || starting || !my.value) return
    const { key, ...how } = link
    const answer = await launch(key, how)
    if (answer === 'busy' || answer === 'failed') return
    // A guest may be about to sign in: the link waits for that.
    if (answer === 'unknown' && my.value.audience === 'guest') return
    session.remove(PENDING_KEY)
    if (answer === 'unknown') notice.value = labels.value.tourUnavailable
  }

  // ---- life cycle

  /** Runs once in the browser, when the page is there and the host has passed its adapter. */
  async function start(): Promise<void> {
    if (started || !options.enabled || !adapter.value) return
    started = true
    hiddenChecklists.value = local.get<string[]>(HIDDEN_KEY) ?? []

    const link = readTourLink(window.location.search, options)
    if (link) {
      const { key, ...how } = link
      rememberTour(key, how)
      runner.forget() // a fresh link beats a tour that was under way
      await env.rewriteAddress(address => stripTourLink(address, options))
    }
    const earlier = runner.stored()
    resuming.value = Boolean(earlier)
    const resumed = earlier
      ? launch(earlier.key, {
          ...(earlier.preview ? { preview: earlier.preview } : {}),
          ...(earlier.counts === undefined ? {} : { counts: earlier.counts }),
        }, true).then((answer) => {
          if (answer === 'unknown') runner.forget()
          resuming.value = false
        })
      : undefined
    if (my.value) void startPending() // loaded on the server
    else await reload()
    await resumed
    watch([lang, surface], () => void reload())
  }

  function setAdapter(next: ShopHelpAdapter): void {
    adapter.value = next
  }

  function open(articleKey?: string): void {
    notice.value = ''
    view.value = articleKey ? { name: 'article', key: articleKey } : { name: 'home' }
    isOpen.value = true
  }

  function close(): void {
    isOpen.value = false
  }

  return {
    options, adapter, my, loading, error, surface, lang, labels, page, visible, checklist, welcomeDue, welcomeOpen, canRequest,
    isOpen, view, running, notice, welcomeFrames, ownPage, runner,
    setAdapter, start, reload, search, article, salesContact, submitRequest, dismissWelcome, completeItem, hideChecklist,
    startTour, stopTour: runner.stop, rememberTour, navigate, open, close,
  }
}
