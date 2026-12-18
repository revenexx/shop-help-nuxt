import type { Ref } from 'vue'
import { safePath } from './address'
import { findAnchor, waitFor } from './anchors'
import { fill } from './labels'
import type { Stage } from './stage'
import type { HelpStore } from './store'
import type { HelpTour, HelpTourStep, RunningTour, ShopHelpLabels, StartTourOptions, TourEnd } from './types'

export const RUN_KEY = 'shop-help:run'
/** A tour interrupted for longer than this is not picked up again. */
const RUN_LIFETIME = 30 * 60_000
/** On the page that is already there a step shows at once or not at all. */
const SAME_PAGE = 1500
const ARRIVAL = 3000

/** What survives a full page load in the middle of a tour. */
export interface StoredRun extends StartTourOptions {
  key: string
  index: number
  direction: 1 | -1
  /** The highest 1-based step shown so far; 0: none. */
  reached: number
  /** `moving`: the page load was asked for by the tour itself. */
  phase: 'moving' | 'showing'
  path: string
}

export interface RunnerEnv {
  running: Ref<RunningTour | null>
  store: HelpStore
  stage: Stage
  labels: () => ShopHelpLabels
  navigate: (path: string) => unknown
  isCurrentPath: (path: string) => boolean
  /** The path in the address bar. */
  here: () => string
  anchorTimeout: number
  find?: (anchor: string) => HTMLElement | null
  onStarted: (key: string, step: number, options: StartTourOptions) => void
  onEnd: (key: string, end: TourEnd, step: number, options: StartTourOptions & { preview?: string }) => void
  onMissing: (tour: HelpTour, step: HelpTourStep, number: number) => void
}

interface Run {
  tour: HelpTour
  options: StartTourOptions
  index: number
  reached: number
  path: string
  moving: boolean
  left: boolean
  abort: AbortController
}

export type TourRunner = ReturnType<typeof createTourRunner>

/**
 * Walks one tour at a time: goes to a step's page, waits for its element,
 * shows it, and leaves out what is not there.
 */
export function createTourRunner(env: RunnerEnv) {
  const samePage = Math.min(SAME_PAGE, env.anchorTimeout)
  const find = env.find ?? (anchor => findAnchor(anchor))
  let run: Run | null = null

  const stored = () => env.store.get<StoredRun>(RUN_KEY, RUN_LIFETIME)

  function persist(current: Run, phase: StoredRun['phase'], index: number, direction: 1 | -1) {
    env.store.set(RUN_KEY, {
      key: current.tour.key, ...current.options, index, direction, reached: current.reached, phase, path: env.here(),
    } satisfies StoredRun)
  }

  /** The page a step is on: its own path, else that of the nearest step before it. */
  function pageOf(tour: HelpTour, index: number): string | null {
    for (let i = index; i >= 0; i--) {
      const path = safePath(tour.steps[i]?.path)
      if (path) return path
    }
    return safePath(tour.start_path)
  }

  async function begin(tour: HelpTour, options: StartTourOptions, resume?: StoredRun): Promise<boolean> {
    if (run) return false
    const current: Run = run = {
      tour, options, index: resume?.index ?? 0, reached: resume?.reached ?? 0, path: resume?.path ?? '',
      moving: false, left: false, abort: new AbortController(),
    }
    env.running.value = {
      key: tour.key, title: tour.title, step: current.reached, total: tour.steps.length,
      preview: tour.preview || Boolean(options.preview), waiting: true,
    }
    window.addEventListener('keydown', onKeydown)
    if (resume?.phase === 'showing' && resume.path !== env.here()) await relocate(current)
    else await go(current, current.index, resume?.direction ?? 1, { arrived: Boolean(resume), exact: !resume })
    return true
  }

  /**
   * Shows the step, or the next one in that direction that can be shown.
   * `arrived`: the page load for this step has already happened.
   * `exact`: make sure of the page even when the step does not name one.
   */
  async function go(current: Run, index: number, direction: 1 | -1, how: { arrived?: boolean, exact?: boolean } = {}): Promise<void> {
    current.abort.abort()
    const { signal } = current.abort = new AbortController()
    current.left = false
    wait(true)
    const { steps } = current.tour
    for (let i = index; i >= 0 && i < steps.length; i += direction) {
      const step = steps[i]!
      const arrived = Boolean(how.arrived) && i === index
      const path = direction < 0 || how.exact ? pageOf(current.tour, i) : safePath(step.path)
      let timeout = arrived ? env.anchorTimeout : samePage
      if (path && !arrived && !env.isCurrentPath(path)) {
        env.stage.clear()
        persist(current, 'moving', i, direction)
        current.moving = true
        try {
          await Promise.race([env.navigate(path), new Promise(resolve => setTimeout(resolve, env.anchorTimeout))])
        }
        catch { /* the element will not be there, and the step is left out */ }
        // A host may load the page in full: then this page is still here for a moment.
        await waitFor(() => env.isCurrentPath(path), ARRIVAL, signal)
        if (signal.aborted) return
        timeout = env.anchorTimeout
      }
      const element = await waitFor(() => find(step.anchor), timeout, signal)
      if (signal.aborted) return
      current.moving = false
      if (element) return show(current, i, direction)
      env.onMissing(current.tour, step, i + 1)
    }
    // Nothing further back: the step that was on screen comes back.
    if (direction < 0) return go(current, current.index, 1, { exact: true })
    finish(current.reached ? 'completed' : 'unavailable')
  }

  async function show(current: Run, index: number, direction: 1 | -1) {
    const { tour, options } = current
    const step = tour.steps[index]!
    const labels = env.labels()
    const first = !current.reached
    current.index = index
    current.reached = Math.max(current.reached, index + 1)
    current.path = env.here()
    persist(current, 'showing', index, direction)
    if (first) env.onStarted(tour.key, index + 1, options)
    const position = fill(labels.stepOf, { step: index + 1, total: tour.steps.length })
    env.running.value = { ...env.running.value!, step: index + 1 }
    await env.stage.show({
      element: () => find(step.anchor),
      title: step.title,
      body: step.body,
      placement: step.placement,
      progress: env.running.value.preview ? `${labels.preview} · ${position}` : position,
      labels,
      first: index === 0,
      last: index === tour.steps.length - 1,
      next,
      previous,
      skip: stop,
      lost: () => {
        if (run === current && current.index === index && !current.left && !env.running.value?.waiting) void go(current, index + 1, 1)
      },
    })
    if (run === current) wait(false)
  }

  /** The person went to another page on their own: go on there when the tour does, else end it. */
  async function relocate(current: Run) {
    current.abort.abort()
    const { signal } = current.abort = new AbortController()
    current.left = false
    wait(true)
    const { steps } = current.tour
    const ahead = steps[current.index + 1]
    const here = steps[current.index]
    const aheadPath = safePath(ahead?.path)
    if (aheadPath) {
      if (env.isCurrentPath(aheadPath)) return go(current, current.index + 1, 1, { arrived: true })
    }
    else if (ahead && await waitFor(() => find(ahead.anchor), samePage, signal)) {
      return go(current, current.index + 1, 1, { arrived: true })
    }
    if (signal.aborted) return
    if (here && await waitFor(() => find(here.anchor), samePage, signal)) return go(current, current.index, 1, { arrived: true })
    if (!signal.aborted) finish('abandoned')
  }

  function finish(end: TourEnd) {
    if (!run) return
    const { tour, options, reached, abort } = run
    run = null
    abort.abort()
    window.removeEventListener('keydown', onKeydown)
    env.store.remove(RUN_KEY)
    env.stage.clear()
    env.running.value = null
    env.onEnd(tour.key, end === 'abandoned' && !reached ? 'unavailable' : end, reached, tour.preview ? { preview: '1', ...options } : options)
  }

  function wait(waiting: boolean) {
    if (env.running.value) env.running.value = { ...env.running.value, waiting }
  }

  function next() {
    if (!run || env.running.value?.waiting) return
    if (run.index >= run.tour.steps.length - 1) finish('completed')
    else void go(run, run.index + 1, 1)
  }

  function previous() {
    if (!run || env.running.value?.waiting || run.index === 0) return
    void go(run, run.index - 1, -1)
  }

  function stop() {
    finish('abandoned')
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (event.key === 'Escape') return stop()
    // The arrows belong to whatever is being edited or chosen in.
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="listbox"], [role="menu"], [role="tablist"], [role="radiogroup"], [role="slider"], [role="grid"]')) return
    if (event.key === 'ArrowRight') next()
    else if (event.key === 'ArrowLeft') previous()
  }

  return {
    stored,
    begin,
    next,
    previous,
    stop,
    forget: () => env.store.remove(RUN_KEY),
    /** The address changed; the page may still be the old one. */
    leaving() {
      if (!run || run.moving || run.left || env.here() === run.path) return
      run.left = true
      run.abort.abort()
      env.stage.clear()
      wait(true)
    },
    /** The new page is drawn. */
    arrived() {
      if (run?.left) void relocate(run)
    },
  }
}
