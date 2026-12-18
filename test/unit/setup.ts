import { ref, shallowRef } from 'vue'
import { vi, type Mock } from 'vitest'
import { createShopHelp, SHOP_HELP, type ShopHelpEnv } from '../../src/runtime/help'
import type { Stage, StageCard, StageWait } from '../../src/runtime/stage'
import { createStore } from '../../src/runtime/store'
import type { HelpMy, HelpTour, HelpTourStep, ShopHelpAdapter, ShopHelpPublicOptions } from '../../src/runtime/types'

export const OPTIONS: ShopHelpPublicOptions = {
  enabled: true, surface: 'shop', tourParam: 'tour', previewParam: 'tour_preview', countsParam: 'tour_counts',
  anchorTimeout: 150, pendingMinutes: 15, labels: {},
}

export const makeMy = (changes: Partial<HelpMy> = {}): HelpMy => ({
  surface: 'shop', audience: 'contact', visible: true,
  welcome: { enabled: false, seen: false },
  checklist: {
    key: 'start', title: 'Getting started', done: 1, total: 4, completed: false,
    items: [
      { id: 'i1', title: 'First order', done: true, tour: null, path: '/cart', duration_seconds: null, manual: false },
      { id: 'i2', title: 'Quick order', done: false, tour: 'quick', path: '/quick', duration_seconds: 45, manual: false },
      { id: 'i3', title: 'Look around', done: false, tour: null, path: '/account', duration_seconds: null, manual: false },
      { id: 'i4', title: 'Tell them', done: false, tour: null, path: null, duration_seconds: null, manual: true },
    ],
  },
  articles: [{ key: 'returns', title: 'Returns', pages: ['orders'] }, { key: 'cart-help', title: 'About the cart', pages: ['cart'] }],
  tours: [
    { key: 'quick', title: 'Quick order', summary: 'Fast', duration_seconds: 45, step_count: 3, pages: ['cart'], start_path: '/quick', state: null },
    { key: 'team', title: 'Invite', summary: '', duration_seconds: 120, step_count: 2, pages: [], start_path: '/team', state: 'completed' },
  ],
  contact: { name: 'Service', phone: '+49 30 00', email: 'service@example.com' },
  request_form: 'contact',
  ...changes,
})

export const makeStep = (position: number, anchor: string, path: string | null = null): HelpTourStep =>
  ({ id: `s${position}`, position, anchor, path, title: `Title ${position}`, body: `Body ${position}`, placement: 'auto' })

export const makeTour = (steps: HelpTourStep[], changes: Partial<HelpTour> = {}): HelpTour =>
  ({ key: 'quick', title: 'Quick order', summary: '', start_path: '/quick', duration_seconds: 45, preview: false, steps, ...changes })

export function memoryStorage(): Storage {
  const data = new Map<string, string>()
  return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } as Storage
}

type Mocked = 'load' | 'search' | 'article' | 'tour' | 'progress' | 'navigate' | 'onMissingAnchor'
/** Typed as mocks all through: a test that passes a plain function does not ask it afterwards. */
export type MockAdapter = { [K in Mocked]: Mock<NonNullable<ShopHelpAdapter[K]>> }

export interface World {
  path: string
  /** Anchors per path. */
  pages: Record<string, string[]>
  address: string
  session: Storage
}

/** The whole help without a browser: pages are lists of anchors, the stage only remembers its card. */
export function setup(changes: { adapter?: Partial<ShopHelpAdapter>, world?: Partial<World>, options?: Partial<ShopHelpPublicOptions>, env?: Partial<ShopHelpEnv>, my?: HelpMy | null } = {}) {
  const world: World = { path: '/', pages: {}, address: '/', session: memoryStorage(), ...changes.world }
  const stage = { card: null as StageCard | null, show: vi.fn(async (card: StageCard) => { stage.card = card; stage.line = null }), clear: vi.fn(() => { stage.card = null; stage.line = null }), line: null as StageWait | null, wait: vi.fn((line: StageWait) => { stage.card = null; stage.line = line }) } satisfies Stage & { card: StageCard | null, line: StageWait | null }
  const tour = makeTour([makeStep(1, 'a'), makeStep(2, 'b'), makeStep(3, 'c', '/cart')])
  const adapter = {
    load: vi.fn(async () => makeMy()),
    search: vi.fn(async () => []),
    article: vi.fn(async (key: string) => ({ key, title: 'Returns', body: 'One\n\n- two', pages: [], tour: null })),
    tour: vi.fn(async () => tour),
    progress: vi.fn(async () => ({ stored: true })),
    navigate: vi.fn((path: string) => { world.path = path.split('?')[0]! }),
    onMissingAnchor: vi.fn(),
    ...changes.adapter,
  } satisfies ShopHelpAdapter
  const locale = ref('en')
  const help = createShopHelp({
    options: { ...OPTIONS, ...changes.options },
    my: shallowRef(changes.my ?? null),
    locale: () => locale.value,
    navigate: vi.fn((address: string) => { world.path = address.split('?')[0]! }),
    path: () => world.path,
    address: () => world.path,
    rewriteAddress: (rewrite) => { world.address = rewrite(world.address) },
    session: createStore(() => world.session),
    local: createStore(() => world.session),
    stage,
    find: anchor => world.pages[world.path]?.includes(anchor) ? document.createElement('div') : null,
    ...changes.env,
  })
  help.setAdapter(adapter)
  return { help, adapter: adapter as unknown as MockAdapter, stage, world, locale, global: { provide: { [SHOP_HELP as symbol]: help } } }
}

/** Clicks inside the element of an anchor, as the page would see it. */
export function click(anchor: string, init: MouseEventInit = {}) {
  const element = document.body.appendChild(document.createElement('div'))
  element.dataset.tour = anchor
  const row = element.appendChild(document.createElement('button'))
  row.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true, cancelable: true, detail: 1, ...init }))
  element.remove()
}

export const key = (name: string, target: EventTarget = window) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true }))
