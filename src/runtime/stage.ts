import type { Driver, PopoverDOM } from 'driver.js'
import { parseText } from './text'
import type { HelpPlacement, ShopHelpLabels } from './types'

/** One step as it is drawn. */
export interface StageCard {
  /** Asked again whenever the page replaces the element. */
  element: () => HTMLElement | null
  title: string
  body: string
  placement: HelpPlacement
  progress: string
  labels: ShopHelpLabels
  /** The person uses the element itself: no next button. */
  click: boolean
  first: boolean
  last: boolean
  next: () => void
  previous: () => void
  skip: () => void
  /** The element left the page and did not come back. */
  lost: () => void
}

/** The line at the edge of the page while the tour waits. The page stays usable. */
export interface StageWait {
  text: string
  progress?: string
  back?: { label: string, act: () => void }
  stop: { label: string, act: () => void }
}

export interface Stage {
  show: (card: StageCard) => Promise<void>
  wait: (line: StageWait) => void
  clear: () => void
}

/** How long an element may be gone while the page draws itself again. */
const REDRAW = 2500
/** How long a step brings its element back when something else scrolls, such as the router. */
const HOLD = 3000

function textNodes(body: string): HTMLElement[] {
  return parseText(body).map((block) => {
    const element = document.createElement(block.type === 'list' ? 'ul' : 'p')
    if (block.type === 'paragraph') element.textContent = block.text
    else {
      for (const item of block.items) {
        element.append(Object.assign(document.createElement('li'), { textContent: item }))
      }
    }
    return element
  })
}

/**
 * Fills the card driver.js draws. driver.js writes its texts as HTML, so it
 * only ever gets placeholders and the real texts go in as text.
 */
export function fillCard(dom: PopoverDOM, card: StageCard): void {
  dom.title.textContent = card.title
  dom.description.replaceChildren(...textNodes(card.body))
  if (card.click) {
    dom.description.append(Object.assign(document.createElement('p'), { className: 'shop-help-step__hint', textContent: card.labels.useMarked }))
  }
  dom.progress.textContent = card.progress
  dom.progress.id = 'shop-help-step-progress'
  dom.wrapper.insertBefore(dom.progress, dom.title)
  dom.wrapper.setAttribute('aria-labelledby', `shop-help-step-progress ${dom.title.id}`)
  dom.previousButton.textContent = card.labels.previous
  dom.nextButton.textContent = card.last ? card.labels.done : card.labels.next
  dom.nextButton.dataset.shopHelp = 'next'
  dom.previousButton.dataset.shopHelp = 'previous'
  if (!card.last || card.click) {
    const skip = document.createElement('button')
    skip.type = 'button'
    skip.className = 'shop-help-step__skip'
    skip.dataset.shopHelp = 'skip'
    skip.textContent = card.labels.skip
    skip.addEventListener('click', () => card.skip())
    dom.footer.prepend(skip)
  }
}

/** Is the element where the person can see it? One that is taller than the window only has to fill its middle. */
export function inWindow(box: { top: number, bottom: number }, height: number): boolean {
  return box.bottom - box.top > height ? box.top <= height / 2 && box.bottom >= height / 2 : box.top >= 0 && box.bottom <= height
}

function drawWait({ text, progress, back, stop }: StageWait): HTMLElement {
  const line = document.createElement('div')
  line.className = 'shop-help-wait'
  line.dataset.shopHelpWait = ''
  const status = document.createElement('div')
  status.setAttribute('role', 'status')
  if (progress) status.append(Object.assign(document.createElement('strong'), { textContent: progress }), ' ')
  status.append(text)
  line.append(status)
  for (const [name, button] of [['previous', back], ['skip', stop]] as const) {
    if (!button) continue
    const element = Object.assign(document.createElement('button'), { type: 'button', textContent: button.label })
    element.dataset.shopHelp = name
    element.addEventListener('click', button.act)
    line.append(element)
  }
  return line
}

/** Draws the steps with driver.js, loaded with the first one. */
export function createDriverStage(): Stage {
  let driver: Driver | undefined
  let watch: ReturnType<typeof setInterval> | undefined
  let line: HTMLElement | undefined
  let release = () => {}
  let turn = 0

  function clear() {
    turn++
    clearInterval(watch)
    release()
    line?.remove()
    line = undefined
    driver?.destroy()
    driver = undefined
    document.documentElement.classList.remove('shop-help-touring')
  }

  async function show(card: StageCard) {
    const mine = ++turn
    const { driver: create } = await import('driver.js')
    if (mine !== turn) return
    line?.remove()
    line = undefined
    const calm = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    driver ??= create({
      animate: !calm,
      duration: 250,
      smoothScroll: !calm,
      allowClose: false,
      allowScroll: true,
      allowKeyboardControl: false,
      overlayClickBehavior: 'none',
      stagePadding: 6,
      stageRadius: 6,
      popoverOffset: 8,
      popoverClass: 'shop-help-step',
      waitForRemovedElement: REDRAW,
    })
    document.documentElement.classList.add('shop-help-touring')
    driver.highlight({
      element: card.element as () => Element,
      onElementMissing: () => {
        if (mine === turn) card.lost()
      },
      popover: {
        title: card.title ? '-' : '',
        description: card.body || card.click ? '-' : '',
        ...(card.placement === 'auto' ? {} : { side: card.placement }),
        showButtons: [...(card.first ? [] : ['previous' as const]), ...(card.click ? [] : ['next' as const])],
        showProgress: true,
        progressText: '-',
        nextBtnText: '-',
        prevBtnText: '-',
        onNextClick: () => card.next(),
        onPrevClick: () => card.previous(),
        onPopoverRender: dom => fillCard(dom, card),
      },
    })

    // Content that loads above the element moves it without resizing it. And the
    // router scrolls to the top once a page is drawn, which would end the
    // scroll to the element: until the person scrolls, it is brought back.
    clearInterval(watch)
    release()
    let hold = true
    const letGo = () => {
      hold = false
    }
    window.addEventListener('wheel', letGo, { passive: true })
    window.addEventListener('touchmove', letGo, { passive: true })
    window.addEventListener('keydown', letGo)
    release = () => {
      window.removeEventListener('wheel', letGo)
      window.removeEventListener('touchmove', letGo)
      window.removeEventListener('keydown', letGo)
    }
    const until = Date.now() + HOLD
    let before = ''
    watch = setInterval(() => {
      const element = card.element()
      const box = element?.getBoundingClientRect()
      const now = box ? [box.x, box.y, box.width, box.height].map(Math.round).join() : before
      if (before && now !== before) driver?.refresh()
      else if (box && before && hold && Date.now() < until && !inWindow(box, window.innerHeight)) {
        element!.scrollIntoView({ block: box.height > window.innerHeight ? 'start' : 'center', inline: 'nearest', behavior: calm ? 'auto' : 'smooth' })
      }
      before = now
    }, 150)
  }

  function wait(next: StageWait) {
    clear()
    line = document.body.appendChild(drawWait(next))
  }

  return { show, wait, clear }
}
