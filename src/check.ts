import { readFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import type { Browser, BrowserContextOptions, Page } from 'playwright-core'
import type { HelpAnchorReport, HelpExpectedAnchor, HelpSurface } from './runtime/types'

export interface AnchorCheckOptions {
  /** The address of the shop, such as `https://shop.example.com`. */
  base: string
  expected: HelpExpectedAnchor[]
  surface?: HelpSurface
  /** Sent to the shop's own origin only, never to a third party on its pages. */
  headers?: Record<string, string>
  /** A Playwright storage state (file path), for pages behind a sign-in. */
  storageState?: string
  /** How long an anchor may take to appear, in milliseconds. Default 10000. */
  timeout?: number
  /** The installed browser to use. Default `chrome`. */
  channel?: string
  viewport?: { width: number, height: number }
  /** Says what went on, page by page. Never gets a header or a query. */
  log?: (line: string) => void
  /** Bring a browser of your own; it is not closed. */
  browser?: Browser
}

export const USAGE = `shop-help-check: does every step of every tour find its element?

  shop-help-check --base <url> --expected <file or url> [options]

  --base <url>               the shop to open
  --expected <file|url>      the JSON of GET /help/anchors/expected
  --surface <name>           shop (default) or sales-portal
  --header "Name: value"     sent to the shop, repeatable
  --expected-header "N: v"   sent with the request for --expected, repeatable
  --storage-state <file>     a Playwright storage state, for pages behind a sign-in
  --viewport <w>x<h>         default 1280x900
  --timeout <ms>             per page, default 10000
  --channel <name>           the installed browser, default chrome
  --help

Headers can come from the environment instead, as JSON objects:
SHOP_HELP_HEADERS and SHOP_HELP_EXPECTED_HEADERS. No header is ever printed.

Prints the body for POST /help/anchors/report. Exit code 0: all found,
1: something is missing, 2: the check could not run.
`

/** A step without a path is on the page of the step before it. */
export function groupByPage(expected: HelpExpectedAnchor[]): Map<string, Set<string>> {
  const pages = new Map<string, Set<string>>()
  const last = new Map<string, string>()
  for (const { tour, anchor, path } of [...expected].sort((a, b) => a.step - b.step)) {
    const page = path ?? last.get(tour) ?? '/'
    last.set(tour, page)
    pages.set(page, (pages.get(page) ?? new Set()).add(anchor))
  }
  return pages
}

/** Waits until all anchors are visible or the time is up, and answers with those that are. */
async function visibleAnchors(page: Page, anchors: string[], timeout: number): Promise<string[]> {
  const look = (wanted: string[]) => {
    const seen = new Set<string>()
    for (const element of document.querySelectorAll<HTMLElement>('[data-tour]')) {
      const { width, height } = element.getBoundingClientRect()
      if (width > 0 && height > 0 && element.checkVisibility({ visibilityProperty: true })) seen.add(element.dataset.tour!)
    }
    return wanted.filter(anchor => seen.has(anchor))
  }
  const end = Date.now() + timeout
  for (;;) {
    // A page that is just navigating has no document to ask.
    const seen = await page.evaluate(look, anchors).catch(() => [] as string[])
    if (seen.length === anchors.length || Date.now() >= end) return seen
    await page.waitForTimeout(150)
  }
}

/** Opens every page the tours use. An anchor is found when every page that needs it shows it. */
export async function checkAnchors(options: AnchorCheckOptions): Promise<HelpAnchorReport> {
  const { expected, surface = 'shop', headers = {}, timeout = 10_000, log = () => {} } = options
  const base = new URL(options.base)
  const all = new Set(expected.map(one => one.anchor))
  const missing = new Set<string>()
  if (all.size) {
    const { chromium } = await import('playwright-core')
    const browser = options.browser ?? await chromium.launch({ channel: options.channel ?? 'chrome' })
    try {
      const context = await browser.newContext({
        viewport: options.viewport ?? { width: 1280, height: 900 },
        ...(options.storageState ? { storageState: options.storageState } : {}),
      } satisfies BrowserContextOptions)
      if (Object.keys(headers).length) {
        await context.route(url => url.origin === base.origin, route => route.continue({ headers: { ...route.request().headers(), ...headers } }))
      }
      for (const [path, anchors] of groupByPage(expected)) {
        const page = await context.newPage()
        const name = path.split(/[?#]/)[0]
        let seen: string[] = []
        try {
          const target = new URL(path, base)
          if (target.origin !== base.origin) throw new Error('not a page of this shop')
          const answer = await page.goto(target.href, { waitUntil: 'domcontentloaded', timeout: Math.max(timeout, 30_000) })
          if (answer && answer.status() >= 400) log(`${name}: answered ${answer.status()}`)
          seen = await visibleAnchors(page, [...anchors], timeout)
          const landed = new URL(page.url()).pathname
          if (landed !== target.pathname) log(`${name}: landed on ${landed}`)
        }
        catch (error) {
          log(`${name}: could not be opened (${(error as Error).message.split('\n')[0]!.replace(/[?#]\S*/g, '')})`)
        }
        const absent = [...anchors].filter(anchor => !seen.includes(anchor))
        for (const anchor of absent) missing.add(anchor)
        log(`${name}: ${anchors.size - absent.length} of ${anchors.size} found${absent.length ? `, missing ${absent.join(', ')}` : ''}`)
        await page.close()
      }
      await context.close()
    }
    finally {
      if (!options.browser) await browser.close()
    }
  }
  return {
    surface,
    found: [...all].filter(anchor => !missing.has(anchor)).sort(),
    missing: [...missing].sort(),
  }
}

/** `Name: value` lines, over a JSON object from the environment. */
export function readHeaders(lines: string[] = [], json?: string): Record<string, string> {
  const headers: Record<string, string> = {}
  if (json?.trim()) {
    let parsed: unknown
    try {
      parsed = JSON.parse(json)
    }
    catch {
      throw new Error('the headers in the environment are not a JSON object')
    }
    for (const [name, value] of Object.entries(parsed as object)) headers[name.toLowerCase()] = String(value)
  }
  for (const line of lines) {
    const at = line.indexOf(':')
    // The line itself may hold a secret, so it is not repeated here.
    if (at < 1) throw new Error('a header has to read "Name: value"')
    headers[line.slice(0, at).trim().toLowerCase()] = line.slice(at + 1).trim()
  }
  return headers
}

export async function readExpected(source: string, headers: Record<string, string> = {}): Promise<HelpExpectedAnchor[]> {
  let text: string
  if (/^https?:\/\//i.test(source)) {
    const answer = await fetch(source, { headers: { accept: 'application/json', ...headers } })
    if (!answer.ok) throw new Error(`the expected anchors answered ${answer.status}`)
    text = await answer.text()
  }
  else {
    text = await readFile(source, 'utf8')
  }
  let data: HelpExpectedAnchor[] | { items?: HelpExpectedAnchor[] }
  try {
    data = JSON.parse(text)
  }
  catch {
    throw new Error('the expected anchors are not JSON')
  }
  const items = Array.isArray(data) ? data : data?.items
  if (!Array.isArray(items) || items.some(item => typeof item?.anchor !== 'string')) throw new Error('the expected anchors have no "items" with an "anchor" each')
  return items
}

export interface CheckOutput {
  out: (text: string) => void
  err: (text: string) => void
}

/** The command line. Answers with the exit code. */
export async function main(
  argv: string[],
  env: Record<string, string | undefined> = {},
  { out, err }: CheckOutput = { out: text => process.stdout.write(text), err: text => process.stderr.write(text) },
): Promise<0 | 1 | 2> {
  try {
    const { values } = parseArgs({
      args: argv,
      options: {
        'base': { type: 'string' },
        'expected': { type: 'string' },
        'surface': { type: 'string', default: 'shop' },
        'header': { type: 'string', multiple: true },
        'expected-header': { type: 'string', multiple: true },
        'storage-state': { type: 'string' },
        'viewport': { type: 'string', default: '1280x900' },
        'timeout': { type: 'string', default: '10000' },
        'channel': { type: 'string', default: 'chrome' },
        'help': { type: 'boolean', default: false },
      },
    })
    if (values.help) {
      out(USAGE)
      return 0
    }
    if (!values.base || !values.expected) throw new Error('--base and --expected are needed, see --help')
    if (!URL.canParse(values.base)) throw new Error('--base is not an address')
    if (values.surface !== 'shop' && values.surface !== 'sales-portal') throw new Error('--surface is shop or sales-portal')
    const size = /^(\d+)x(\d+)$/.exec(values.viewport)
    if (!size) throw new Error('--viewport reads like 1280x900')
    const timeout = Number(values.timeout)
    if (!(timeout > 0)) throw new Error('--timeout is a number of milliseconds')

    const expected = await readExpected(values.expected, readHeaders(values['expected-header'], env.SHOP_HELP_EXPECTED_HEADERS))
    if (!expected.length) err('No anchors are expected: no tour is published for this surface.\n')
    const report = await checkAnchors({
      base: values.base,
      expected,
      surface: values.surface,
      headers: readHeaders(values.header, env.SHOP_HELP_HEADERS),
      ...(values['storage-state'] ? { storageState: values['storage-state'] } : {}),
      viewport: { width: Number(size[1]), height: Number(size[2]) },
      timeout,
      channel: values.channel,
      log: line => err(`${line}\n`),
    })
    out(`${JSON.stringify(report, null, 2)}\n`)
    return report.missing.length ? 1 : 0
  }
  catch (error) {
    const { message, code } = error as Error & { code?: string }
    err(code === 'ERR_MODULE_NOT_FOUND'
      ? 'shop-help-check needs playwright-core: npm i -D playwright-core\n'
      : `shop-help-check: ${message}\n`)
    return 2
  }
}
