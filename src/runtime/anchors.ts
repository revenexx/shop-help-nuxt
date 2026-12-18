/** On screen in the sense of the layout: a hidden or folded twin does not count. */
export function isVisible(element: Element): boolean {
  if (!element.isConnected) return false
  const box = element.getBoundingClientRect()
  if (box.width <= 0 || box.height <= 0) return false
  return typeof element.checkVisibility === 'function'
    ? element.checkVisibility({ visibilityProperty: true })
    : getComputedStyle(element).visibility !== 'hidden'
}

/** The first visible element with `data-tour="<anchor>"`. */
export function findAnchor(anchor: string, visible: (element: Element) => boolean = isVisible): HTMLElement | null {
  for (const element of document.querySelectorAll<HTMLElement>('[data-tour]')) {
    if (element.dataset.tour === anchor && visible(element)) return element
  }
  return null
}

/** Asks again and again until `check` answers, the time is up (milliseconds, or a question) or the signal aborts. */
export async function waitFor<T>(check: () => T | null | undefined | false, limit: number | (() => boolean), signal?: AbortSignal): Promise<T | null> {
  const end = Date.now() + (typeof limit === 'number' ? limit : 0)
  const expired = typeof limit === 'number' ? () => Date.now() >= end : limit
  for (;;) {
    if (signal?.aborted) return null
    const answer = check()
    if (answer) return answer
    if (expired()) return null
    await new Promise(resolve => setTimeout(resolve, 60))
  }
}
