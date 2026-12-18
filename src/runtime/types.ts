/**
 * The data contract. The first half mirrors the answers of the revenexx Help
 * app field by field; the second half is what the host passes in.
 */

/** Where the help is drawn. */
export type HelpSurface = 'shop' | 'sales-portal'
/** The languages the content and the built-in labels exist in. */
export type HelpLang = 'de' | 'en'
/** Who is looking. `guest` is nobody signed in. */
export type HelpAudience = 'guest' | 'contact' | 'rep'

export interface HelpChecklistItem {
  id: string
  title: string
  done: boolean
  /** The key of the tour that shows how it is done. */
  tour: string | null
  /** The page where it is done. */
  path: string | null
  duration_seconds: number | null
  /** The person ticks it off; every other item is ticked off by what they do. */
  manual: boolean
}

export interface HelpChecklist {
  key: string
  title: string
  done: number
  total: number
  completed: boolean
  items: HelpChecklistItem[]
}

export interface HelpArticleLine {
  key: string
  title: string
  /** The page keys the article belongs to. */
  pages: string[]
}

export type HelpTourState = 'started' | 'completed' | 'abandoned'

export interface HelpTourLine {
  key: string
  title: string
  summary: string
  duration_seconds: number | null
  step_count: number
  pages: string[]
  start_path: string | null
  state: HelpTourState | null
}

export interface HelpContact {
  name: string | null
  phone: string | null
  email: string | null
}

/** Everything one person needs on one surface: `GET /help/my`. */
export interface HelpMy {
  surface: HelpSurface
  audience: HelpAudience
  /** false: no help is drawn at all. */
  visible: boolean
  welcome: { enabled: boolean, seen: boolean }
  checklist: HelpChecklist | null
  articles: HelpArticleLine[]
  tours: HelpTourLine[]
  /** The shop's general contact. */
  contact: HelpContact
  /** The slug of the request form; null: no request is offered. */
  request_form: string | null
}

/** One hit of `GET /help/search`. */
export interface HelpSearchItem {
  type: 'article' | 'tour'
  key: string
  title: string
  excerpt: string
}

/** `GET /help/my/articles/{key}`. */
export interface HelpArticle {
  key: string
  title: string
  /** Plain text: blank lines between paragraphs, `- ` starts a list item. Never HTML. */
  body: string
  pages: string[]
  tour: string | null
}

export type HelpPlacement = 'auto' | 'top' | 'bottom' | 'left' | 'right'

export interface HelpTourStep {
  id: string
  position: number
  /** The value of `data-tour` the step points at. */
  anchor: string
  /** The page the step is on; null: the page of the step before. */
  path: string | null
  title: string
  body: string
  placement: HelpPlacement
  /**
   * `next` (also when missing): the person reads and goes on. `click`: the
   * person uses the marked place itself, and the tour follows.
   */
  advance?: 'next' | 'click'
}

/** `GET /help/my/tours/{key}`. */
export interface HelpTour {
  key: string
  title: string
  summary: string
  start_path: string | null
  duration_seconds: number | null
  preview: boolean
  steps: HelpTourStep[]
}

/** The body of `POST /help/my/progress`. */
export interface HelpProgressEntry {
  surface: HelpSurface
  kind: 'welcome' | 'tour' | 'item'
  /** `welcome`, the tour key or the checklist item id. */
  ref: string
  state: HelpTourState | 'dismissed'
  /** The 1-based step a tour reached. */
  step?: number
  /** The session was opened by a sales user for a buyer. */
  acting?: boolean
  /** With `acting`: count it for the buyer all the same. */
  counts?: boolean
}

/** One entry of `GET /help/anchors/expected`. */
export interface HelpExpectedAnchor {
  tour: string
  step: number
  anchor: string
  path: string | null
}

/** The body of `POST /help/anchors/report`. */
export interface HelpAnchorReport {
  surface: HelpSurface
  found: string[]
  missing: string[]
}

/** The person's own contact, such as their sales representative. */
export interface HelpSalesContact {
  name: string
  photo_url?: string | null
  role?: string | null
  phone?: string | null
  email?: string | null
}

/** A request written in the panel's own form. */
export interface HelpRequest {
  /** The slug from `request_form`. */
  form: string
  message: string
  /** Asked for when the person is a guest. */
  email?: string
  /** The page key the person was on. */
  page: string | null
}

/** Handed to every read, so the host does not have to keep track of it. */
export interface HelpContext {
  surface: HelpSurface
  lang: HelpLang
}

export interface HelpMissingAnchor {
  surface: HelpSurface
  tour: string
  /** The 1-based step that was skipped. */
  step: number
  anchor: string
  path: string | null
  preview: boolean
}

/**
 * What the host brings: the package knows no gateway address. Only `load`,
 * `search`, `article`, `tour` and `progress` are required.
 *
 * A read answers null for anything the person may not see. An error with
 * `statusCode` or `status` 404 counts as null.
 */
export interface ShopHelpAdapter {
  load: (context: HelpContext & { acting: boolean }) => Promise<HelpMy | null>
  search: (q: string, context: HelpContext) => Promise<HelpSearchItem[] | { items: HelpSearchItem[] }>
  article: (key: string, context: HelpContext) => Promise<HelpArticle | null>
  tour: (key: string, options: HelpContext & { preview?: string }) => Promise<HelpTour | null>
  /** An answer of `{ stored: false }` keeps the state on screen as it was. */
  progress: (entry: HelpProgressEntry) => Promise<{ stored?: boolean } | unknown>

  /** Default: the module option `surface`. */
  surface?: HelpSurface
  /** The current language. Read reactively; default: `$i18n.locale`, else `en`. */
  lang?: () => string | null | undefined
  /** Read reactively. The page key, unless the page set one with `setHelpPage()`. */
  currentPage?: () => string | null | undefined
  /** Is this session one a sales user opened for a buyer? */
  acting?: () => boolean
  /** Go to a path of the help content. Default: the Nuxt router. */
  navigate?: (path: string) => unknown
  /** Is this path the page on screen? Default: same path, with or without a language prefix. */
  isCurrentPath?: (path: string) => boolean
  /** The person's own contact; null: the shop's general contact is shown. */
  salesContact?: () => Promise<HelpSalesContact | null>
  /** Sends the panel's own request form. Without it the host fills the `request` slot or there is no request. */
  submitRequest?: (request: HelpRequest) => Promise<unknown>
  /** Texts of the host. Read reactively, they win over the module option `labels`. */
  labels?: () => Partial<ShopHelpLabels> | undefined
  /** A step was skipped because its anchor is not on the page. */
  onMissingAnchor?: (info: HelpMissingAnchor) => void
}

export interface ShopHelpLabels {
  help: string
  open: string
  close: string
  back: string
  search: string
  searchPlaceholder: string
  searching: string
  noResults: string
  searchFailed: string
  forThisPage: string
  tours: string
  articles: string
  startTour: string
  showMe: string
  loading: string
  articleMissing: string
  seconds: string
  minutes: string
  stateStarted: string
  stateCompleted: string
  stateAbandoned: string
  contact: string
  yourContact: string
  phone: string
  email: string
  request: string
  requestMessage: string
  requestEmail: string
  requestSend: string
  requestSending: string
  requestSent: string
  requestFailed: string
  tourUnavailable: string
  stepOf: string
  next: string
  previous: string
  done: string
  skip: string
  /** Shown in the card of a `click` step. Links, buttons and rows alike. */
  useMarked: string
  /** Shown while the next step is awaited. */
  tourWaiting: string
  preview: string
  progressOf: string
  itemDone: string
  itemOpen: string
  markDone: string
  goThere: string
  hide: string
  welcomeTitle: string
  welcomeText: string
  welcomeClose: string
}

export interface StartTourOptions {
  /** The token of a draft. A preview writes no progress. */
  preview?: string
  /** In a session opened for a buyer: count the progress for the buyer. */
  counts?: boolean
}

/** The tour on screen. */
export interface RunningTour {
  key: string
  title: string
  /** 1-based; 0 until the first step shows. */
  step: number
  total: number
  preview: boolean
  /** The next step's page or element is still being waited for. */
  waiting: boolean
}

/** Why a tour ended. `unavailable`: not one of its steps could be shown. */
export type TourEnd = 'completed' | 'abandoned' | 'unavailable'

/** What the module hands to the browser and the server. */
export interface ShopHelpPublicOptions {
  enabled: boolean
  surface: HelpSurface
  tourParam: string
  previewParam: string
  countsParam: string
  anchorTimeout: number
  pendingMinutes: number
  labels: Partial<Record<HelpLang, Partial<ShopHelpLabels>>>
}
