// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'
import type { PopoverDOM } from 'driver.js'
import { findAnchor, waitFor } from '../../src/runtime/anchors'
import { LABELS } from '../../src/runtime/labels'
import { createDriverStage, fillCard, inWindow, type StageCard } from '../../src/runtime/stage'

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
    click: false, first: true, last: false, next: vi.fn(), previous: vi.fn(), skip: vi.fn(), lost: vi.fn(), ...changes,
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

  it('asks to use the marked place and can always be ended', () => {
    const parts = dom()
    fillCard(parts, card({ click: true, last: true, body: '' }))
    expect(parts.description.textContent).toBe(LABELS.en.useMarked)
    expect(parts.footer.querySelector('[data-shop-help="skip"]')).not.toBeNull()
  })
})

describe('waiting', () => {
  it('says so in a line with the way back and out, until it is cleared', () => {
    const stage = createDriverStage()
    const [back, stop] = [vi.fn(), vi.fn()]
    stage.wait({ text: 'Waiting <b>', progress: 'Step 1 of 2', back: { label: 'Back', act: back }, stop: { label: 'End', act: stop } })
    stage.wait({ text: 'Waiting <b>', progress: 'Step 1 of 2', back: { label: 'Back', act: back }, stop: { label: 'End', act: stop } })
    const lines = document.querySelectorAll('[data-shop-help-wait]')
    expect(lines).toHaveLength(1)
    expect(lines[0]!.querySelector('[role="status"]')!.textContent).toBe('Step 1 of 2 Waiting <b>')
    const buttons = lines[0]!.querySelectorAll('button')
    buttons[0]!.click()
    buttons[1]!.click()
    expect([back.mock.calls.length, stop.mock.calls.length]).toEqual([1, 1])
    stage.clear()
    expect(document.querySelector('[data-shop-help-wait]')).toBeNull()
  })

  it('knows whether an element is in the window', () => {
    expect(inWindow({ top: 10, bottom: 50 }, 100)).toBe(true)
    expect(inWindow({ top: -10, bottom: 50 }, 100)).toBe(false)
    expect(inWindow({ top: 90, bottom: 120 }, 100)).toBe(false)
    expect(inWindow({ top: -50, bottom: 300 }, 100)).toBe(true)
    expect(inWindow({ top: 80, bottom: 300 }, 100)).toBe(false)
  })
})
