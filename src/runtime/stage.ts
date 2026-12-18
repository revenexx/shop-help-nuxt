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
  first: boolean
  last: boolean
  next: () => void
  previous: () => void
  skip: () => void
  /** The element left the page and did not come back. */
  lost: () => void
}

export interface Stage {
  show: (card: StageCard) => Promise<void>
  clear: () => void
}

/** How long an element may be gone while the page draws itself again. */
const REDRAW = 2500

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
  dom.progress.textContent = card.progress
  dom.progress.id = 'shop-help-step-progress'
  dom.wrapper.insertBefore(dom.progress, dom.title)
  dom.wrapper.setAttribute('aria-labelledby', `shop-help-step-progress ${dom.title.id}`)
  dom.previousButton.textContent = card.labels.previous
  dom.nextButton.textContent = card.last ? card.labels.done : card.labels.next
  dom.nextButton.dataset.shopHelp = 'next'
  dom.previousButton.dataset.shopHelp = 'previous'
  if (!card.last) {
    const skip = document.createElement('button')
    skip.type = 'button'
    skip.className = 'shop-help-step__skip'
    skip.dataset.shopHelp = 'skip'
    skip.textContent = card.labels.skip
    skip.addEventListener('click', () => card.skip())
    dom.footer.prepend(skip)
  }
}

/** Draws the steps with driver.js, loaded with the first one. */
export function createDriverStage(): Stage {
  let driver: Driver | undefined
  let watch: ReturnType<typeof setInterval> | undefined
  let turn = 0

  function clear() {
    turn++
    clearInterval(watch)
    driver?.destroy()
    driver = undefined
    document.documentElement.classList.remove('shop-help-touring')
  }

  async function show(card: StageCard) {
    const mine = ++turn
    const { driver: create } = await import('driver.js')
    if (mine !== turn) return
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
        description: card.body ? '-' : '',
        ...(card.placement === 'auto' ? {} : { side: card.placement }),
        showButtons: card.first ? ['next'] : ['previous', 'next'],
        showProgress: true,
        progressText: '-',
        nextBtnText: '-',
        prevBtnText: '-',
        onNextClick: () => card.next(),
        onPrevClick: () => card.previous(),
        onPopoverRender: dom => fillCard(dom, card),
      },
    })

    // Content that loads above the element moves it without resizing it.
    clearInterval(watch)
    let before = ''
    watch = setInterval(() => {
      const box = card.element()?.getBoundingClientRect()
      const now = box ? [box.x, box.y, box.width, box.height].map(Math.round).join() : before
      if (before && now !== before) driver?.refresh()
      before = now
    }, 200)
  }

  return { show, clear }
}
