import { writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { $fetch, setup, url } from '@nuxt/test-utils/e2e'
import { chromium, type Browser, type BrowserContextOptions, type Page } from 'playwright-core'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { main } from '../../src/check'
import type { HelpProgressEntry } from '../../src/runtime/types'

/** The playground, built and served, in an installed Chrome: real layout, real router, real page loads. */
await setup({ rootDir: fileURLToPath(new URL('../../playground', import.meta.url)) })

let browser: Browser
let problems: string[] = []
beforeAll(async () => { browser = await chromium.launch({ channel: 'chrome' }) })
afterAll(() => browser?.close())
beforeEach(() => { problems = [] })
afterEach(async () => {
  for (const context of browser.contexts()) await context.close()
  expect(problems).toEqual([])
})

async function open(path: string, demo: Record<string, unknown> = {}, options: BrowserContextOptions = {}, before?: () => void): Promise<Page> {
  const context = await browser.newContext({ viewport: { width: 1200, height: 800 }, ...options })
  await context.addInitScript((demo) => {
    if (localStorage.getItem('demo:ready')) return
    localStorage.setItem('demo:ready', '1')
    for (const [key, value] of Object.entries(demo)) localStorage.setItem(`demo:${key}`, JSON.stringify(value))
  }, demo)
  if (before) await context.addInitScript(before)
  const page = await context.newPage()
  page.on('pageerror', error => problems.push(error.message))
  page.on('console', message => ['error', 'warning'].includes(message.type()) && problems.push(message.text()))
  await page.goto(url(path))
  return page
}

const SEEN = [{ surface: 'shop', kind: 'welcome', ref: 'welcome', state: 'dismissed' }]
const card = (page: Page) => page.getByRole('dialog', { name: /Step \d of \d|Preview/ })
const step = (page: Page, text: string) => card(page).filter({ hasText: text }).waitFor()
const focused = (page: Page) => page.evaluate(() => document.activeElement?.textContent?.trim())
const entries = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('demo:entries') ?? '[]') as HelpProgressEntry[])
const tourStates = async (page: Page) => (await entries(page)).filter(entry => entry.kind === 'tour').map(entry => `${entry.ref}:${entry.state}:${entry.step}`)
const missing = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('demo:missing') ?? '[]'))
/** The highlighted element lies in the window and the card does not cover it. */
async function clear(page: Page, anchor: string) {
  await expect.poll(async () => {
    const target = await page.locator(`[data-tour="${anchor}"]:visible`).boundingBox()
    const box = await card(page).boundingBox()
    const { width, height } = page.viewportSize()!
    if (!target || !box) return 'nothing there'
    if (box.x < 0 || box.y < 0 || box.x + box.width > width || box.y + box.height > height) return `card outside ${JSON.stringify(box)}`
    if (target.y < 0 || target.y + target.height > height) return 'element outside'
    const apart = box.x >= target.x + target.width || target.x >= box.x + box.width || box.y >= target.y + target.height || target.y >= box.y + box.height
    return apart ? 'clear' : 'covered'
  }, { timeout: 4000 }).toBe('clear')
}

it('renders on the server without the help getting in the way', async () => {
  const html = await $fetch<string>('/cart')
  expect(html).toContain('<h1>Cart</h1>')
  expect(html).not.toContain('data-shop-help')
})

it('leaves the colour of what the host puts into a slot alone', async () => {
  const page = await open('/', { signedIn: true, entries: SEEN })
  await page.locator('[data-shop-help-toggle]').click()
  // A host's utility classes live in a layer, so any rule of the module would win over them.
  expect(await page.locator('.shop-help__panel').evaluate((panel) => {
    const style = document.head.appendChild(document.createElement('style'))
    style.textContent = '@layer host { .host-button { color: rgb(255, 255, 255) } }'
    const button = panel.appendChild(document.createElement('button'))
    button.className = 'host-button'
    return getComputedStyle(button).color
  })).toBe('rgb(255, 255, 255)')
})

describe.each([['client navigation', false], ['full page loads', true]])('a tour over several pages with %s', (_name, fullLoads) => {
  it('runs from the link, skips the missing step and completes', async () => {
    const page = await open('/?keep=1&tour=quick-order#here', { signedIn: true, fullLoads, entries: SEEN })
    await step(page, 'Step 1 of 5')
    expect(new URL(page.url()).pathname).toBe('/quick-order')
    await clear(page, 'quick-order.sku')
    await card(page).getByRole('button', { name: 'Next' }).click()
    await step(page, 'Step 3 of 5')
    expect(await missing(page)).toEqual(['quick-order:2:quick-order.gone'])
    expect(await card(page).locator('li').allTextContents()).toEqual(['with quantity', 'with price'])
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 4 of 5')
    expect(new URL(page.url()).pathname).toBe('/cart')
    await clear(page, 'cart.items')
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 5 of 5')
    await clear(page, 'cart.checkout')
    expect(await card(page).getByRole('button', { name: 'End tour' }).count()).toBe(0)
    await card(page).getByRole('button', { name: 'Done' }).click()
    await card(page).waitFor({ state: 'detached' })
    await expect.poll(() => tourStates(page)).toEqual(['quick-order:started:1', 'quick-order:completed:5'])
    expect(await page.evaluate(() => sessionStorage.getItem('shop-help:run'))).toBeNull()
    expect(await page.locator('.driver-overlay').count()).toBe(0)
  })

  it('goes back to the page of the earlier step', async () => {
    const page = await open('/cart?tour=quick-order', { signedIn: true, fullLoads, entries: SEEN })
    await step(page, 'Step 1 of 5')
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 3 of 5')
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 4 of 5')
    await page.keyboard.press('ArrowLeft')
    await step(page, 'Step 3 of 5')
    expect(new URL(page.url()).pathname).toBe('/quick-order')
  })
})

describe('the link', () => {
  it('leaves the address and keeps everything else in it', async () => {
    const page = await open('/?keep=1&tour=find-products&x=a%20b#here', { entries: SEEN })
    await step(page, 'Step 1 of 2')
    const { search, hash } = new URL(page.url())
    expect([...new URLSearchParams(search)]).toEqual([['keep', '1'], ['x', 'a b']])
    expect(hash).toBe('#here')
    await clear(page, 'search.input')
  })

  it('waits for the sign-in', async () => {
    const page = await open('/?tour=quick-order', { entries: SEEN })
    await page.locator('[data-shop-help-toggle]').waitFor()
    await page.waitForTimeout(300)
    expect(await card(page).count()).toBe(0)
    await page.reload()
    await page.click('#sign')
    await step(page, 'Step 1 of 5')
  })

  it('shows a draft and writes nothing', async () => {
    const page = await open('/?tour=draft&tour_preview=secret-draft', { entries: [] })
    await step(page, 'Preview')
    expect(page.url()).toBe(url('/'))
    await page.keyboard.press('Escape')
    await card(page).waitFor({ state: 'detached' })
    expect(await entries(page)).toEqual([])
  })

  it('says so when no step can be shown', async () => {
    const page = await open('/?tour=broken')
    await page.getByText('This tour is not available right now.').waitFor({ timeout: 15_000 })
    expect(await tourStates(page)).toEqual([])
  })
})

describe('the keyboard', () => {
  it('runs a tour from the panel, keeps the focus in the card and gives it back', async () => {
    const page = await open('/')
    await page.locator('[data-shop-help-toggle]').focus()
    await page.keyboard.press('Enter')
    expect(await page.evaluate(() => (document.activeElement as HTMLInputElement).type)).toBe('search')
    await page.locator('[data-start-tour="find-products"]').focus()
    await page.keyboard.press('Enter')
    await step(page, 'Step 1 of 2')
    await expect.poll(() => focused(page)).toBe('Next')
    const reached = new Set<string | undefined>()
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab')
      reached.add(await page.evaluate(() => document.activeElement?.closest('.shop-help-step, [data-tour="search.input"]') ? 'inside' : document.activeElement?.outerHTML))
    }
    expect([...reached]).toEqual(['inside'])
    await card(page).getByRole('button', { name: 'Next' }).focus()
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 2 of 2')
    await expect.poll(() => focused(page)).toBe('Done')
    await page.keyboard.press('Escape')
    await card(page).waitFor({ state: 'detached' })
    await expect.poll(() => page.evaluate(() => document.activeElement?.hasAttribute('data-shop-help-toggle'))).toBe(true)
    expect(await tourStates(page)).toEqual(['find-products:started:1', 'find-products:abandoned:2'])
  })
})

describe('the person acts during a tour', () => {
  it('goes on when their click leads to the next step\'s page', async () => {
    const page = await open('/quick-order?tour=quick-order', { signedIn: true, entries: SEEN })
    await step(page, 'Step 1 of 5')
    await page.locator('[data-tour="quick-order.sku"]').fill('4711')
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 1 of 5')
    await card(page).getByRole('button', { name: 'Next' }).click()
    await step(page, 'Step 3 of 5')
    await page.click('#to-cart')
    await step(page, 'Step 4 of 5')
  })

  it('shows the same step after a reload and ends when they go elsewhere', async () => {
    const page = await open('/cart?tour=quick-order', { signedIn: true, entries: SEEN })
    await step(page, 'Step 1 of 5')
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 3 of 5')
    await page.reload()
    await step(page, 'Step 3 of 5')
    await page.goto(url('/other'))
    await expect.poll(() => tourStates(page), { timeout: 8000 }).toEqual(['quick-order:started:1', 'quick-order:abandoned:3'])
    expect(await card(page).count()).toBe(0)
  })

  it('follows an element the page moves, and leaves one that goes', async () => {
    const page = await open('/?tour=find-products')
    await step(page, 'Step 1 of 2')
    await page.evaluate(() => document.body.prepend(Object.assign(document.createElement('div'), { style: 'height:200px' })))
    await clear(page, 'search.input')
    await page.evaluate(() => document.querySelectorAll('[data-tour="search.input"]').forEach(element => element.remove()))
    await step(page, 'Step 2 of 2')
  })
})

describe.each([['client navigation', false], ['a full page load', true]])('a step the person does themselves, with %s', (_name, fullLoads) => {
  const start = (demo = {}) => open('/list?tour=rows', { slow: true, fullLoads, ...demo })

  it('follows the click on a row to a slow page and finishes there', async () => {
    const page = await start()
    await step(page, 'Step 1 of 3')
    expect(await card(page).locator('[data-shop-help="next"]:visible').count()).toBe(0)
    await card(page).getByText('use the marked place').waitFor()
    await page.getByRole('link', { name: 'Customer 2' }).click()
    await page.locator('[data-shop-help-wait]').getByText('The tour is running').waitFor()
    if (process.env.SHOP_HELP_SHOTS) await page.screenshot({ path: join(process.env.SHOP_HELP_SHOTS, 'wait.png') })
    await step(page, 'Step 2 of 3')
    expect(new URL(page.url()).pathname).toBe('/detail/2')
    expect(await page.locator('[data-shop-help-wait]').count()).toBe(0)
    await card(page).getByRole('button', { name: 'Next' }).click()
    await step(page, 'Step 3 of 3')
    await page.keyboard.press('ArrowLeft')
    await step(page, 'Step 2 of 3')
    expect(page.url()).toBe(url('/detail/2?tab=notes'))
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 3 of 3')
    await card(page).getByRole('button', { name: 'Done' }).click()
    await expect.poll(() => tourStates(page)).toEqual(['rows:started:1', 'rows:completed:3'])
    expect(await missing(page)).toEqual([])
  })

  it('works with the keyboard alone, back and Escape included', async () => {
    const page = await start({ slow: false })
    await step(page, 'Step 1 of 3')
    const row = page.getByRole('link', { name: 'Customer 1' })
    await expect.poll(async () => {
      await page.keyboard.press('Tab')
      return row.evaluate(element => element === document.activeElement)
    }).toBe(true)
    await page.keyboard.press('Enter')
    await step(page, 'Step 2 of 3')
    await page.keyboard.press('ArrowLeft')
    await step(page, 'Step 1 of 3')
    expect(new URL(page.url()).pathname).toBe('/list')
    await page.keyboard.press('Escape')
    await card(page).waitFor({ state: 'detached' })
    await expect.poll(() => tourStates(page)).toEqual(['rows:started:1', 'rows:abandoned:2'])
  })

  it('completes with the click on the last step', async () => {
    const page = await open('/list?tour=last-click', { fullLoads })
    await step(page, 'Step 1 of 1')
    await page.getByRole('link', { name: 'Customer 3' }).click()
    await page.waitForURL('**/detail/3?tab=notes')
    await expect.poll(async () => (await tourStates(page)).at(-1)).toBe('last-click:completed:1')
    await page.waitForTimeout(500)
    expect(await card(page).count()).toBe(0)
  })

  it('can be stopped while it waits', async () => {
    const page = await start()
    await step(page, 'Step 1 of 3')
    await page.getByRole('link', { name: 'Customer 2' }).click()
    await page.locator('[data-shop-help-wait]').getByRole('button', { name: 'End tour' }).click()
    await expect.poll(() => tourStates(page)).toEqual(['rows:started:1', 'rows:abandoned:1'])
    await page.waitForTimeout(3500)
    expect(await card(page).count()).toBe(0)
  })
})

describe('the page and the tour', () => {
  it('starts only once the page has hydrated', async () => {
    const page = await open('/hydrating?tour=far-down&keep=1')
    await page.waitForTimeout(500)
    expect(new URL(page.url()).search).toBe('?tour=far-down&keep=1')
    expect(await card(page).count()).toBe(0)
    await step(page, 'Step 1 of 2')
  })

  it('keeps the element in the window when the router scrolls to the top', async () => {
    const page = await open('/?tour=far-down')
    await step(page, 'Step 1 of 2')
    await card(page).getByRole('button', { name: 'Next' }).click()
    await step(page, 'Step 2 of 2')
    // What a router does after a late page or a transition, in the middle of the tour's own scroll.
    await page.evaluate(() => window.scrollTo(0, 0))
    await page.waitForTimeout(1500)
    expect(await page.evaluate(() => scrollY)).toBeGreaterThan(100)
    await clear(page, 'cart.checkout')
  })

  it('lets the person scroll away', async () => {
    const page = await open('/cart?tour=far-down')
    await step(page, 'Step 1 of 2')
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 2 of 2')
    await page.waitForTimeout(800)
    await page.mouse.move(600, 100)
    await page.mouse.wheel(0, -3000)
    await page.waitForTimeout(800)
    expect(await page.evaluate(() => scrollY)).toBe(0)
  })
})

describe('the welcome dialog', () => {
  it('holds back a tour from a link, then lets it run', async () => {
    const page = await open('/?tour=find-products', { signedIn: true })
    const welcome = page.getByRole('dialog', { name: 'Welcome' })
    await welcome.waitFor()
    await page.waitForTimeout(400)
    expect(await card(page).count()).toBe(0)
    await page.keyboard.press('Escape')
    await step(page, 'Step 1 of 2')
    expect((await entries(page))[0]).toEqual(SEEN[0])
    await page.keyboard.press('Escape')
    await page.reload()
    await page.locator('[data-shop-help-toggle]').waitFor()
    expect(await welcome.count()).toBe(0)
  })

  it('starts the tour it offers', async () => {
    const page = await open('/', { signedIn: true })
    await page.getByRole('dialog', { name: 'Welcome' }).getByRole('button', { name: 'Show me' }).click()
    await step(page, 'Step 1 of 5')
  })
})

describe('the checklist', () => {
  it('moves on with the tour and is gone once all is done', async () => {
    const page = await open('/', { signedIn: true, entries: SEEN })
    const list = page.locator('[data-shop-help-checklist]')
    await list.getByText('1 of 3 done').waitFor()
    await list.getByRole('button', { name: 'Mark as done: Tell your colleagues' }).click()
    await list.getByText('2 of 3 done').waitFor()
    await list.getByRole('button', { name: 'Show me: Order quickly' }).click()
    for (const number of [1, 3, 4, 5]) {
      await step(page, `Step ${number} of 5`)
      await page.keyboard.press('ArrowRight')
    }
    await card(page).waitFor({ state: 'detached' })
    await page.getByRole('link', { name: 'Home' }).click()
    await page.getByRole('heading', { name: 'Home' }).waitFor()
    expect(await list.count()).toBe(0)
  })
})

describe('on a phone, with less motion', () => {
  it('fits 360 pixels', async () => {
    const page = await open('/quick-order', { signedIn: true, entries: SEEN }, { viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' })
    await page.locator('[data-shop-help-toggle]').tap()
    const panel = page.getByRole('dialog', { name: 'Help' })
    await panel.getByText('Kim Example').waitFor()
    const box = (await panel.boundingBox())!
    expect(box.x).toBeGreaterThanOrEqual(0)
    expect(box.y).toBeGreaterThanOrEqual(0)
    expect(box.x + box.width).toBeLessThanOrEqual(360)
    if (process.env.SHOP_HELP_SHOTS) await page.screenshot({ path: join(process.env.SHOP_HELP_SHOTS, 'phone-panel.png') })
    await panel.locator('[data-start-tour="quick-order"]').tap()
    for (const [number, anchor] of [[1, 'quick-order.sku'], [3, 'quick-order.add'], [4, 'cart.items'], [5, 'cart.checkout']] as const) {
      await step(page, `Step ${number} of 5`)
      await clear(page, anchor)
      if (process.env.SHOP_HELP_SHOTS) await page.screenshot({ path: join(process.env.SHOP_HELP_SHOTS, `phone-step-${number}.png`) })
      expect(await page.evaluate(() => document.body.classList.contains('driver-fade'))).toBe(false)
      await card(page).locator('[data-shop-help="next"]').tap()
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  })
})

describe('a browser without storage for the session', () => {
  it('still runs a tour', async () => {
    const page = await open('/?tour=find-products', {}, {}, () => {
      Object.defineProperty(window, 'sessionStorage', { get() { throw new DOMException('denied', 'SecurityError') } })
    })
    await step(page, 'Step 1 of 2')
    await page.keyboard.press('Escape')
    await card(page).waitFor({ state: 'detached' })
    await page.locator('[data-shop-help-toggle]').click()
    await page.locator('[data-shop-help-contact]').waitFor()
    if (process.env.SHOP_HELP_SHOTS) await page.screenshot({ path: join(process.env.SHOP_HELP_SHOTS, 'panel.png') })
    await page.locator('[data-start-tour="find-products"]').click()
    await step(page, 'Step 1 of 2')
    await page.keyboard.press('ArrowRight')
    await step(page, 'Step 2 of 2')
  })
})

describe('the anchor check', () => {
  it('reports found and missing, and sends headers to the shop only', async () => {
    const file = join(tmpdir(), `shop-help-expected-${process.pid}.json`)
    const run = async (items: object[]) => {
      await writeFile(file, JSON.stringify({ items }))
      let out = ''
      let err = ''
      const code = await main(['--base', url('/'), '--expected', file, '--timeout', '1500', '--header', 'Authorization: Bearer topsecret'], {}, { out: text => void (out += text), err: text => void (err += text) })
      expect(out + err).not.toContain('topsecret')
      return { code, report: JSON.parse(out) }
    }
    const found = [
      { tour: 'a', step: 1, anchor: 'quick-order.sku', path: '/quick-order' },
      { tour: 'a', step: 2, anchor: 'quick-order.add', path: null },
      { tour: 'a', step: 3, anchor: 'cart.items', path: '/cart' },
    ]
    expect(await run(found)).toEqual({ code: 0, report: { surface: 'shop', found: ['cart.items', 'quick-order.add', 'quick-order.sku'], missing: [] } })
    expect(await run([...found, { tour: 'a', step: 4, anchor: 'cart.gone', path: '/cart' }])).toEqual({
      code: 1, report: { surface: 'shop', found: ['cart.items', 'quick-order.add', 'quick-order.sku'], missing: ['cart.gone'] },
    })
  })
})
