import { describe, expect, it, vi } from 'vitest'
import { readTourLink, safePath, samePath, stripTourLink } from '../../src/runtime/address'
import { fill, formatDuration, helpLang, LABELS, resolveLabels } from '../../src/runtime/labels'
import { createStore } from '../../src/runtime/store'
import { parseText } from '../../src/runtime/text'

const NAMES = { tourParam: 'tour', previewParam: 'tour_preview', countsParam: 'tour_counts' }

describe('the link of a tour', () => {
  it('names the tour, the draft and whether it counts', () => {
    expect(readTourLink('?a=1&tour=quick-order&tour_preview=abc&tour_counts=1', NAMES)).toEqual({ key: 'quick-order', preview: 'abc', counts: true })
    expect(readTourLink('?tour=x&tour_counts=0', NAMES)).toEqual({ key: 'x', counts: false })
    expect(readTourLink('?tour=%20&q=1', NAMES)).toBeNull()
    expect(readTourLink('', NAMES)).toBeNull()
  })

  it('leaves the address without touching the rest', () => {
    expect(stripTourLink('/a?tour=x', NAMES)).toBe('/a')
    expect(stripTourLink('/a?b=1%2C2&tour=x&c=%20d&b=3&flag&tour_preview=t&tour_counts=1#part?tour=y', NAMES)).toBe('/a?b=1%2C2&c=%20d&b=3&flag#part?tour=y')
    expect(stripTourLink('/a?tourist=1&bad=%E0%A4%A&%E0%A4%A=1', NAMES)).toBe('/a?tourist=1&bad=%E0%A4%A&%E0%A4%A=1')
    expect(stripTourLink('/a#top', NAMES)).toBe('/a#top')
  })
})

describe('paths', () => {
  it('follows only paths of this site', () => {
    expect(safePath('/cart?a=1#b')).toBe('/cart?a=1#b')
    for (const path of ['//evil.example', '/\\evil.example', '/\t/evil.example', 'https://evil.example', 'javascript:alert(1)', 'cart', '', null, undefined]) expect(safePath(path)).toBeNull()
  })

  it('knows the page with and without a language prefix', () => {
    expect(samePath('/de/cart', '/cart')).toBe(true)
    expect(samePath('/de-AT/cart/', '/cart?x=1')).toBe(true)
    expect(samePath('/de', '/')).toBe(true)
    expect(samePath('/', '/')).toBe(true)
    expect(samePath('/cart/items', '/cart')).toBe(false)
    expect(samePath('/cart', '/')).toBe(false)
  })
})

describe('labels', () => {
  it('cuts a locale to its language and falls back to English', () => {
    expect(['de', 'de-AT', 'de_CH', 'DE'].map(helpLang)).toEqual(['de', 'de', 'de', 'de'])
    expect(['en-GB', 'fr', 'den', '', null, undefined].map(helpLang)).toEqual(['en', 'en', 'en', 'en', 'en', 'en'])
  })

  it('has the same texts in both languages', () => {
    expect(Object.keys(LABELS.de)).toEqual(Object.keys(LABELS.en))
  })

  it('takes overrides, the later one first, and ignores empty ones', () => {
    const labels = resolveLabels('en', { help: 'Support', next: 'Go' }, { next: 'On', done: ' ' })
    expect([labels.help, labels.next, labels.done]).toEqual(['Support', 'On', 'Done'])
    expect(LABELS.en.help).toBe('Help')
  })

  it('fills in values and formats a duration', () => {
    expect(fill('{a} of {b} {c}', { a: 1, b: 2 })).toBe('1 of 2 {c}')
    expect([45, 60, 90, 0, null].map(seconds => formatDuration(seconds, LABELS.en))).toEqual(['45 sec', '1 min', '2 min', '', ''])
  })
})

describe('plain text', () => {
  it('splits into paragraphs and lists', () => {
    expect(parseText('One\ntwo\n\nThree:\n- a\n- b\n  more\n\nFour\r\n\r\n- c')).toEqual([
      { type: 'paragraph', text: 'One\ntwo' },
      { type: 'paragraph', text: 'Three:' },
      { type: 'list', items: ['a', 'b more'] },
      { type: 'paragraph', text: 'Four' },
      { type: 'list', items: ['c'] },
    ])
  })

  it('interprets nothing else', () => {
    expect(parseText('<b>x</b> -5 - 3')).toEqual([{ type: 'paragraph', text: '<b>x</b> -5 - 3' }])
    expect(parseText(null)).toEqual([])
  })
})

describe('the store', () => {
  const memory = () => {
    const data = new Map<string, string>()
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) } as Storage
  }

  it('keeps a value for its lifetime', () => {
    const storage = memory()
    const now = vi.fn(() => 1000)
    const store = createStore(() => storage, now)
    store.set('a', { b: 1 })
    expect(store.get('a', 500)).toEqual({ b: 1 })
    now.mockReturnValue(1501)
    expect(store.get('a', 500)).toBeNull()
    expect(storage.getItem('a')).toBeNull()
  })

  it('survives a storage that throws, is missing or holds nonsense', () => {
    const broken = createStore(() => { throw new Error('denied') })
    broken.set('a', 1)
    expect(broken.get('a')).toBe(1) // for this page
    broken.remove('a')
    expect(broken.get('a')).toBeNull()
    expect(createStore(() => undefined).get('a')).toBeNull()
    const storage = memory()
    storage.setItem('a', '{nonsense')
    storage.setItem('b', '"text"')
    expect(createStore(() => storage).get('a')).toBeNull()
    expect(createStore(() => storage).get('b')).toBeNull()
  })
})
