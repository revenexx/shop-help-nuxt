// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { PopoverDOM } from 'driver.js'
import { findAnchor, waitFor } from '../../src/runtime/anchors'
import { LABELS } from '../../src/runtime/labels'
import { fillCard, type StageCard } from '../../src/runtime/stage'

describe('finding the element', () => {
  it('takes the visible one of several', () => {
    document.body.innerHTML = '<i data-tour="a.b" id="one"></i><i data-tour="a.b" id="two"></i><i data-tour="c" id="three"></i>'
    expect(findAnchor('a.b', element => element.id !== 'one')?.id).toBe('two')
    expect(findAnchor('a.b', () => false)).toBeNull()
    expect(findAnchor('"]; *', () => true)).toBeNull()
  })

  it('waits for a bounded time and stops when told to', async () => {
    let ready = false
    setTimeout(() => { ready = true }, 80)
    expect(await waitFor(() => ready && 'yes', 1000)).toBe('yes')
    expect(await waitFor(() => null, 70)).toBeNull()
    const abort = new AbortController()
    const waiting = waitFor(() => null, 60_000, abort.signal)
    abort.abort()
    expect(await waiting).toBeNull()
  })
})

describe('the card', () => {
  const dom = () => {
    const make = (tag = 'div') => document.createElement(tag)
    const parts = { wrapper: make(), title: make(), description: make(), progress: make('span'), footer: make(), nextButton: make('button'), previousButton: make('button') }
    parts.title.id = 'driver-popover-title'
    parts.wrapper.append(parts.title, parts.description, parts.footer)
    return parts as unknown as PopoverDOM
  }
  const card = (changes: Partial<StageCard> = {}): StageCard => ({
    element: () => null, title: '<b>T</b>', body: 'x <i>y</i>\n\n- a', placement: 'auto', progress: 'Step 1 of 2', labels: LABELS.en,
    first: true, last: false, next: vi.fn(), previous: vi.fn(), skip: vi.fn(), lost: vi.fn(), ...changes,
  })

  it('writes texts as text and names itself with step and title', () => {
    const parts = dom()
    const one = card()
    fillCard(parts, one)
    expect(parts.title.innerHTML).toBe('&lt;b&gt;T&lt;/b&gt;')
    expect(parts.description.innerHTML).toBe('<p>x &lt;i&gt;y&lt;/i&gt;</p><ul><li>a</li></ul>')
    expect(parts.wrapper.getAttribute('aria-labelledby')).toBe('shop-help-step-progress driver-popover-title')
    expect(parts.nextButton.textContent).toBe('Next')
    parts.footer.querySelector<HTMLElement>('[data-shop-help="skip"]')!.click()
    expect(one.skip).toHaveBeenCalledOnce()
  })

  it('ends with "Done" and nothing to skip', () => {
    const parts = dom()
    fillCard(parts, card({ last: true }))
    expect(parts.nextButton.textContent).toBe('Done')
    expect(parts.footer.querySelector('[data-shop-help="skip"]')).toBeNull()
  })
})
