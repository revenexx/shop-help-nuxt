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
/** On a page that has been there for a while, a step shows at once or not at all. */
const SETTLED = 1500
const ARRIVAL = 3000
/** How long a step may take before the person is told that the tour is waiting. */
const PATIENCE = 300

/** What survives a full page load in the middle of a tour. */
export interface StoredRun extends StartTourOptions {
  key: string
  index: number
  direction: 1 | -1
  /** The highest 1-based step shown so far; 0: none. */
  reached: number
  /**
   * `moving`: the page load was asked for by the tour itself. `clicked`: the
   * person used the marked place of a `click` step.
   */
  phase: 'moving' | 'showing' | 'clicked'
  path: string
  /** The address each step was shown at. */
  visited?: Record<number, string>
  viaClick?: boolean
}

export interface RunnerEnv {
  running: Ref<RunningTour | null>
  store: HelpStore
  stage: Stage
  labels: () => ShopHelpLabels
  /** Goes to a path of the content. */
  navigate: (path: string) => unknown
  /** Goes back to an address the person has been at, taken as it is. */
  revisit: (address: string) => unknown
  isCurrentPath: (path: string) => boolean
  /** The path in the address bar. */
  here: () => string
  /** The same with query and hash. */
  address: () => string
  anchorTimeout: number
  find?: (anchor: string) => HTMLElement | null
  onStarted: (key: string, step: number, options: StartTourOptions) => void
  onEnd: (key: string, end: TourEnd, step: number, options: StartTourOptions & { preview?: string }) => unknown
  onMissing: (tour: HelpTour, step: HelpTourStep, number: number) => void
}

interface Run {
  tour: HelpTour
  options: StartTourOptions
  index: number
  reached: number
  path: string
  visited: Record<number, string>
  /** The tour itself is changing the page. */
  moving: boolean
  /** The person left the page of the step. */
  left: boolean
  /** The marked place of a `click` step was used; its successor is awaited, however long it takes. */
  clicked: boolean
  /** The step on screen was reached by using the marked place of the one before. */
  viaClick: boolean
  /** "Next" was pressed while the step was still on its way. */
  queued: boolean
  abort: AbortController
}

export type TourRunner = ReturnType<typeof createTourRunner>

const pathOf = (address: string) => address.split(/[?#]/)[0]!
const isClick = (step: HelpTourStep | undefined) => step?.advance === 'click'

/**
 * Walks one tour at a time: goes to a step's page, waits for its element,
 * shows it, and leaves out what is not there.
 */
export function createTourRunner(env: RunnerEnv) {
  const find = env.find ?? (anchor => findAnchor(anchor))
  let run: Run | null = null
  /** The router is on its way: what is on screen is still the old page. */
  let departing = false
  let arrivedAt = Date.now()
  let patience: ReturnType<typeof setTimeout> | undefined
  let lastClick = 0

  const stored = () => env.store.get<StoredRun>(RUN_KEY, RUN_LIFETIME)
  const look = (step: HelpTourStep) => departing ? null : find(step.anchor)
  /** A page gets the whole `anchorTimeout` after its arrival, every step at least a moment. */
  const overdue = (since = Date.now()) => () => Date.now() > Math.max(since + Math.min(SETTLED, env.anchorTimeout), arrivedAt + env.anchorTimeout)

  function persist(current: Run, phase: StoredRun['phase'], index: number, direction: 1 | -1) {
    env.store.set(RUN_KEY, {
      key: current.tour.key, ...current.options, index, direction, reached: current.reached, phase, path: env.here(), visited: current.visited, viaClick: current.viaClick,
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

  /**
   * How to get to a step's page, or null when this is it. A page the person
   * reached by using a marked place has no path in the tour, only the address
   * it was shown at.
   */
  function wayTo(current: Run, index: number, exact: boolean): { go: () => unknown, there: () => boolean } | null {
    const { tour, visited } = current
    const address = visited[index]
    if (exact && address) {
      const there = () => env.here() === pathOf(address)
      if (there() && !departing) return null
      let named = index
      while (named > 0 && !safePath(tour.steps[named]!.path) && !isClick(tour.steps[named - 1])) named--
      const reachedByClick = named > 0 && !safePath(tour.steps[named]!.path)
      if (there() || reachedByClick) return { go: () => env.revisit(address), there }
    }
    const path = exact ? pageOf(tour, index) : safePath(tour.steps[index]!.path)
    const there = () => env.isCurrentPath(path!)
    return !path || there() ? null : { go: () => env.navigate(path), there }
  }

  async function begin(tour: HelpTour, options: StartTourOptions, resume?: StoredRun): Promise<boolean> {
    if (run) return false
    const current: Run = run = {
      tour, options, index: Math.min(resume?.index ?? 0, tour.steps.length - 1), reached: resume?.reached ?? 0, path: resume?.path ?? '',
      visited: { ...resume?.visited }, moving: false, left: false, clicked: false, viaClick: Boolean(resume?.viaClick), queued: false, abort: new AbortController(),
    }
    env.running.value = {
      key: tour.key, title: tour.title, step: current.reached, total: tour.steps.length,
      preview: tour.preview || Boolean(options.preview), waiting: true,
    }
    window.addEventListener('keydown', onKeydown)
    window.addEventListener('click', onClick, true)
    if (resume?.phase === 'clicked') await awaitNext(current)
    else if (resume?.phase === 'showing' && resume.path !== env.here()) await relocate(current)
    else await go(current, current.index, resume?.direction ?? 1, { arrived: Boolean(resume), exact: !resume })
    return true
  }

  /** Ends whatever the run was waiting for and hands out the signal of the next wait. */
  function restart(current: Run): AbortSignal {
    current.abort.abort()
    current.abort = new AbortController()
    Object.assign(current, { left: false, moving: false, clicked: false, queued: false })
    wait(true)
    return current.abort.signal
  }

  /**
   * Shows the step, or the next one in that direction that can be shown.
   * `arrived`: the page load for this step has already happened.
   * `exact`: make sure of the page even when the step does not name one.
   */
  async function go(current: Run, index: number, direction: 1 | -1, how: { arrived?: boolean, exact?: boolean, viaClick?: boolean } = {}): Promise<void> {
    const signal = restart(current)
    const { steps } = current.tour
    for (let i = index; i >= 0 && i < steps.length; i += direction) {
      const step = steps[i]!
      const arrived = Boolean(how.arrived) && i === index
      const way = arrived ? null : wayTo(current, i, direction < 0 || Boolean(how.exact))
      let expired = overdue()
      if (way) {
        env.stage.clear()
        persist(current, 'moving', i, direction)
        current.moving = true
        try {
          await Promise.race([way.go(), new Promise(resolve => setTimeout(resolve, env.anchorTimeout))])
        }
        catch { /* the element will not be there, and the step is left out */ }
        // A host may load the page in full: then this page is still here for a moment.
        await waitFor(way.there, ARRIVAL, signal)
        if (signal.aborted) return
        const since = Date.now()
        expired = () => Date.now() > Math.max(since, arrivedAt) + env.anchorTimeout
      }
      else if (arrived) {
        const since = Date.now()
        expired = () => Date.now() > Math.max(since, arrivedAt) + env.anchorTimeout
      }
      const element = await waitFor(() => look(step), expired, signal)
      if (signal.aborted) return
      current.moving = false
      if (element) return show(current, i, direction, i === index && Boolean(how.viaClick))
      env.onMissing(current.tour, step, i + 1)
    }
    // Nothing further back: the step that was on screen comes back.
    if (direction < 0) return go(current, current.index, 1, { exact: true })
    finish(current.reached ? 'completed' : 'unavailable')
  }

  async function show(current: Run, index: number, direction: 1 | -1, viaClick: boolean) {
    const { tour, options } = current
    const step = tour.steps[index]!
    const labels = env.labels()
    const first = !current.reached
    const click = isClick(step)
    current.index = index
    current.reached = Math.max(current.reached, index + 1)
    current.path = env.here()
    current.visited[index] = env.address()
    current.viaClick = viaClick
    persist(current, 'showing', index, direction)
    if (first) env.onStarted(tour.key, index + 1, options)
    env.running.value = { ...env.running.value!, step: index + 1 }
    clearTimeout(patience)
    const { signal } = current.abort
    await env.stage.show({
      element: () => find(step.anchor),
      title: step.title,
      body: step.body,
      placement: step.placement,
      progress: position(current, labels),
      labels,
      click,
      first: index === 0,
      last: index === tour.steps.length - 1,
      next,
      previous,
      skip: stop,
      lost: () => {
        // The marked place may go with the click that used it.
        if (run === current && current.index === index && !click && !current.left && !departing && !env.running.value?.waiting) void go(current, index + 1, 1)
      },
    })
    if (run !== current || signal.aborted) return
    wait(false)
    if (current.queued) {
      current.queued = false
      next()
    }
  }

  function position(current: Run, labels: ShopHelpLabels): string {
    const text = fill(labels.stepOf, { step: current.index + 1, total: current.tour.steps.length })
    return env.running.value?.preview ? `${labels.preview} · ${text}` : text
  }

  /**
   * The marked place was used: the tour goes on as soon as the next step's
   * element is there. Nobody knows how long that takes, so nothing is skipped
   * and nothing ends. The page is free meanwhile, and the person can stop.
   */
  async function awaitNext(current: Run): Promise<void> {
    const signal = restart(current)
    current.clicked = true
    const next = current.tour.steps[current.index + 1]
    if (!next) return finish('completed')
    // The click is still on its way to the page; a page change begins with it.
    await new Promise(resolve => setTimeout(resolve, 50))
    const path = safePath(next.path)
    const found = await waitFor(() => (!path || env.isCurrentPath(path)) && look(next), () => false, signal)
    if (found && !signal.aborted) await go(current, current.index + 1, 1, { arrived: true, viaClick: true })
  }

  /** The person went to another page on their own: go on there when the tour does, else end it. */
  async function relocate(current: Run) {
    const { viaClick } = current
    const signal = restart(current)
    const { steps } = current.tour
    const here = steps[current.index]!
    const ahead = steps[current.index + 1]
    const aheadPath = safePath(ahead?.path)
    const onward = { arrived: true, viaClick: isClick(here) }
    if (aheadPath && env.isCurrentPath(aheadPath)) return go(current, current.index + 1, 1, onward)
    const since = Date.now()
    const answer = await waitFor(() => {
      // The page a click leads to may take its time to change: then this step belongs to the new one.
      if (viaClick && look(here)) return 'here'
      if (ahead && !aheadPath && look(ahead)) return 'ahead'
      return Date.now() - since >= Math.min(SETTLED, env.anchorTimeout) && look(here) ? 'here' : null
    }, ahead && !aheadPath ? overdue(since) : Math.min(SETTLED, env.anchorTimeout) + 100, signal)
    if (signal.aborted) return
    if (answer === 'ahead') return go(current, current.index + 1, 1, onward)
    if (answer === 'here') return go(current, current.index, 1, { arrived: true, viaClick })
    finish('abandoned')
  }

  function finish(end: TourEnd) {
    if (!run) return
    const { tour, options, reached, abort, clicked } = run
    run = null
    abort.abort()
    clearTimeout(patience)
    window.removeEventListener('keydown', onKeydown)
    window.removeEventListener('click', onClick, true)
    env.stage.clear()
    env.running.value = null
    const written = env.onEnd(tour.key, end === 'abandoned' && !reached ? 'unavailable' : end, reached, tour.preview ? { preview: '1', ...options } : options)
    const forget = () => {
      if (!run) env.store.remove(RUN_KEY)
    }
    // The last click may load another page and take the write with it: that page then writes it again.
    if (clicked && end === 'completed') void Promise.resolve(written).then(forget, forget)
    else forget()
  }

  /** On: after a moment the person is told that the tour goes on, and how to stop it. */
  function wait(waiting: boolean) {
    if (!env.running.value) return
    env.running.value = { ...env.running.value, waiting }
    clearTimeout(patience)
    if (!waiting) return
    patience = setTimeout(() => {
      if (!run) return
      const labels = env.labels()
      env.stage.wait({
        text: labels.tourWaiting,
        ...(run.reached ? { progress: position(run, labels), back: { label: labels.previous, act: previous } } : {}),
        stop: { label: labels.skip, act: stop },
      })
    }, PATIENCE)
  }

  function next() {
    if (!run) return
    if (env.running.value?.waiting) {
      // Once, and not for the second half of a double click.
      if (!run.clicked && lastClick < 2) run.queued = true
      return
    }
    if (isClick(run.tour.steps[run.index])) return
    if (run.index >= run.tour.steps.length - 1) finish('completed')
    else void go(run, run.index + 1, 1)
  }

  /** While the tour waits, back means the step that was on screen. */
  function previous() {
    if (!run?.reached) return
    if (env.running.value?.waiting) void go(run, run.index, -1)
    else if (run.index > 0) void go(run, run.index - 1, -1)
  }

  function stop() {
    finish('abandoned')
  }

  /** Sees every click first, also the one Enter or Space makes on a link or a button. */
  function onClick(event: MouseEvent) {
    lastClick = event.detail
    const step = run?.tour.steps[run.index]
    if (!run || !isClick(step) || env.running.value?.waiting) return
    // Those open the place somewhere else.
    if (event.button || event.ctrlKey || event.metaKey || event.shiftKey) return
    if (!event.composedPath().some(node => node instanceof HTMLElement && node.dataset.tour === step!.anchor)) return
    persist(run, 'clicked', run.index, 1)
    const current = run
    if (run.index < run.tour.steps.length - 1) {
      void awaitNext(current)
      return
    }
    current.clicked = true
    wait(true)
    // After the page has had the click.
    setTimeout(() => {
      if (run === current) finish('completed')
    })
  }

  function onKeydown(event: KeyboardEvent) {
    lastClick = 0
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
    /** A page change begins; the old page stays until `arrived`, or for good after `stayed`. */
    departing() {
      departing = true
    },
    stayed() {
      departing = false
    },
    /** The address changed; the page may still be the old one. */
    leaving() {
      if (!run || run.moving || run.clicked || run.left || env.here() === run.path) return
      run.left = true
      run.abort.abort()
      env.stage.clear()
      wait(true)
    },
    /** The new page is drawn. */
    arrived() {
      departing = false
      arrivedAt = Date.now()
      if (run?.left) void relocate(run)
    },
  }
}
