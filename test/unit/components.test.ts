// @vitest-environment happy-dom
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import { createSSRApp, h, nextTick } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { afterEach, describe, expect, it, vi } from 'vitest'
import ShopHelp from '../../src/runtime/components/ShopHelp.vue'
import ShopHelpChecklist from '../../src/runtime/components/ShopHelpChecklist.vue'
import ShopHelpWelcome from '../../src/runtime/components/ShopHelpWelcome.vue'
import { SHOP_HELP } from '../../src/runtime/help'
import type { HelpSearchItem } from '../../src/runtime/types'
import { makeMy, setup } from './setup'

const mounted: VueWrapper[] = []
const show = (component: object, world: ReturnType<typeof setup>, options: object = {}) => {
  const wrapper = mount(component, { global: world.global, attachTo: document.body, ...options })
  mounted.push(wrapper)
  return wrapper
}
afterEach(() => {
  while (mounted.length) mounted.pop()!.unmount()
  vi.useRealTimers()
})

async function panel(changes: Parameters<typeof setup>[0] = {}, options: object = {}) {
  const world = setup({ my: makeMy(), ...changes })
  const wrapper = show(ShopHelp, world, options)
  await nextTick()
  await wrapper.get('[data-shop-help-toggle]').trigger('click')
  await flushPromises()
  return { ...world, wrapper }
}

describe('ShopHelp', () => {
  it('draws nothing without help for the person', async () => {
    for (const my of [null, makeMy({ visible: false })]) {
      expect(show(ShopHelp, setup({ my })).html()).toBe('<!--v-if-->')
    }
  })

  it('opens, focuses the search and gives the focus back', async () => {
    const { wrapper, help } = await panel()
    const toggle = wrapper.get('[data-shop-help-toggle]')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('id')).toBe(toggle.attributes('aria-controls'))
    expect(wrapper.get(`[id="${dialog.attributes('aria-labelledby')}"]`).text()).toBe('Help')
    expect(document.activeElement).toBe(wrapper.get('input').element)
    await wrapper.get('input').trigger('keydown', { key: 'Escape' })
    await nextTick()
    expect(help.isOpen.value).toBe(false)
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(document.activeElement).toBe(toggle.element)
    expect(wrapper.emitted()).toMatchObject({ open: [[]], close: [[]] })
  })

  it('puts what fits the page first', async () => {
    const { wrapper, help } = await panel({ adapter: { currentPage: () => 'orders' } })
    const sections = () => wrapper.findAll('[data-shop-help-section]').map(section => [section.attributes('data-shop-help-section'), ...section.findAll('button').map(button => button.attributes('data-article') ?? button.attributes('data-start-tour'))])
    expect(sections()).toEqual([['page', 'returns'], ['tours', 'quick', 'team'], ['articles', 'cart-help']])
    help.ownPage.value = 'cart'
    await nextTick()
    expect(sections()).toEqual([['page', 'cart-help', 'quick'], ['tours', 'team'], ['articles', 'returns']])
  })

  it('shows duration and state of a tour and starts it', async () => {
    const { wrapper, help } = await panel()
    expect(wrapper.get('[data-start-tour="quick"]').text()).toContain('45 sec')
    expect(wrapper.get('[data-start-tour="team"]').text()).toMatch(/2 min\s*Done/)
    const start = vi.spyOn(help.runner, 'begin').mockResolvedValue(true)
    await wrapper.get('[data-start-tour="quick"]').trigger('click')
    await flushPromises()
    expect(start).toHaveBeenCalledOnce()
    expect(help.isOpen.value).toBe(false)
  })

  it('searches once after the last key and drops a stale answer', async () => {
    const answers: Record<string, (items: HelpSearchItem[]) => void> = {}
    const search = vi.fn((q: string) => new Promise<HelpSearchItem[]>((resolve) => { answers[q] = resolve }))
    const { wrapper } = await panel({ adapter: { search } })
    vi.useFakeTimers()
    const type = async (text: string, wait = 250) => {
      await wrapper.get('input').setValue(text)
      await vi.advanceTimersByTimeAsync(wait)
    }
    await type('c')
    await type('ca', 100)
    await type('cab')
    await type('cable')
    expect(search.mock.calls.map(([q]) => q)).toEqual(['cab', 'cable'])
    expect(wrapper.get('[role="status"]').text()).toBe('Searching')
    const item = (title: string): HelpSearchItem => ({ type: 'article', key: title, title, excerpt: '<b>raw</b>' })
    answers.cable!([item('Cable')])
    await flushPromises()
    answers.cab!([item('Cab')])
    await flushPromises()
    expect(wrapper.get('[data-shop-help-results]').text()).toContain('Cable')
    expect(wrapper.get('[data-shop-help-results]').text()).toContain('<b>raw</b>')
    expect(wrapper.findAll('[data-shop-help-section]')).toHaveLength(0)
    await type('nothing')
    answers.nothing!([])
    await flushPromises()
    expect(wrapper.get('[role="status"]').text()).toBe('No results for "nothing"')
    await type('')
    expect(wrapper.findAll('[data-shop-help-section]').length).toBeGreaterThan(0)
  })

  it('says when the search fails', async () => {
    const { wrapper } = await panel({ adapter: { search: async () => { throw new Error('offline') } } }, { props: { debounce: 0 } })
    await wrapper.get('input').setValue('cable')
    await new Promise(resolve => setTimeout(resolve, 5))
    expect(wrapper.get('[role="status"]').text()).toBe('Search is not available right now.')
  })

  it('opens an article inside the panel as plain text', async () => {
    const { wrapper } = await panel({ adapter: { article: async key => ({ key, title: 'Returns', body: 'A <img src=x onerror=alert(1)>\n\n- one\n- two', pages: [], tour: 'quick' }) } })
    await wrapper.get('[data-article="returns"]').trigger('click')
    await flushPromises()
    const article = wrapper.get('[data-shop-help-article]')
    expect(article.find('img').exists()).toBe(false)
    expect(article.get('p').text()).toBe('A <img src=x onerror=alert(1)>')
    expect(article.findAll('li').map(item => item.text())).toEqual(['one', 'two'])
    expect(wrapper.get('h2').text()).toBe('Returns')
    expect(document.activeElement).toBe(wrapper.get('h2').element)
    expect(wrapper.get('[data-start-tour="quick"]').text()).toBe('Show me')
    await wrapper.get('[data-shop-help-action="back"]').trigger('click')
    expect(wrapper.find('input[type="search"]').exists()).toBe(true)
  })

  it('says when an article is gone', async () => {
    const { wrapper } = await panel({ adapter: { article: async () => { throw Object.assign(new Error('no'), { status: 404 }) } } })
    await wrapper.get('[data-article="returns"]').trigger('click')
    await flushPromises()
    expect(wrapper.text()).toContain('This article is not available right now.')
  })

  it('shows the own contact with only what is given, else the general one', async () => {
    const own = await panel({ adapter: { salesContact: async () => ({ name: 'Kim', role: 'Sales', phone: '+49 (30) 11-1', email: null }) } })
    const card = own.wrapper.get('[data-shop-help-contact]')
    expect(card.text()).toContain('Your contact')
    expect(card.text()).toContain('Kim, Sales')
    expect(card.findAll('a').map(link => link.attributes('href'))).toEqual(['tel:+4930111'])
    expect(card.find('img').exists()).toBe(false)

    for (const salesContact of [async () => null, async () => { throw new Error('offline') }, undefined]) {
      const general = await panel({ adapter: { salesContact } })
      expect(general.wrapper.get('[data-shop-help-contact]').findAll('a').map(link => link.attributes('href'))).toEqual(['tel:+493000', 'mailto:service@example.com'])
    }
    const none = await panel({ my: makeMy({ contact: { name: null, phone: null, email: null } }) })
    expect(none.wrapper.find('[data-shop-help-contact]').exists()).toBe(false)
  })

  it('offers a request only when there is a form and a way to send it', async () => {
    const submitRequest = vi.fn(async () => {})
    const button = '[data-shop-help-action="request"]'
    expect((await panel()).wrapper.find(button).exists()).toBe(false)
    expect((await panel({ my: makeMy({ request_form: null }), adapter: { submitRequest } })).wrapper.find(button).exists()).toBe(false)

    const { wrapper } = await panel({ my: makeMy({ audience: 'guest' }), adapter: { submitRequest, currentPage: () => 'cart' } })
    await wrapper.get(button).trigger('click')
    await wrapper.get('input[type="email"]').setValue('a@example.com')
    await wrapper.get('textarea').setValue(' Hello ')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(submitRequest).toHaveBeenCalledExactlyOnceWith({ form: 'contact', message: 'Hello', email: 'a@example.com', page: 'cart' })
    expect(wrapper.text()).toContain('Thank you')
  })

  it('keeps the text when a request fails, and leaves the form to the host\'s slot', async () => {
    const { wrapper } = await panel({ adapter: { submitRequest: async () => { throw new Error('offline') } } })
    await wrapper.get('[data-shop-help-action="request"]').trigger('click')
    expect(wrapper.find('input[type="email"]').exists()).toBe(false)
    await wrapper.get('textarea').setValue('Hello')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.get('[role="alert"]').text()).toContain('could not be sent')
    expect((wrapper.get('textarea').element as HTMLTextAreaElement).value).toBe('Hello')

    const slot = await panel({}, { slots: { request: (scope: { form: string }) => h('i', scope.form) } })
    await slot.wrapper.get('[data-shop-help-action="request"]').trigger('click')
    expect(slot.wrapper.get('i').text()).toBe('contact')
  })
})

describe('ShopHelpChecklist', () => {
  it('shows progress and starts the tour, goes to the page or ticks off', async () => {
    const world = setup({ my: makeMy() })
    const wrapper = show(ShopHelpChecklist, world)
    expect(wrapper.text()).toContain('1 of 4 done')
    expect(wrapper.get('[role="progressbar"]').attributes()).toMatchObject({ 'aria-valuenow': '1', 'aria-valuemax': '4' })
    expect(wrapper.get('[data-item="i1"]').find('button').exists()).toBe(false)
    const start = vi.spyOn(world.help.runner, 'begin').mockResolvedValue(true)
    await wrapper.get('[data-item="i2"] button').trigger('click')
    await flushPromises()
    expect(start).toHaveBeenCalledOnce()
    await wrapper.get('[data-item="i3"] button').trigger('click')
    expect(world.adapter.navigate).toHaveBeenCalledExactlyOnceWith('/account')
    await wrapper.get('[data-item="i4"] button').trigger('click')
    await flushPromises()
    expect(world.adapter.progress).toHaveBeenCalledExactlyOnceWith({ surface: 'shop', kind: 'item', ref: 'i4', state: 'completed' })
    expect(world.adapter.load).toHaveBeenCalledOnce()
  })

  it('offers to tick off exactly the open manual items, beside what shows them', () => {
    const item = (id: string, changes: object) => ({ id, title: id, done: false, tour: null, path: null, duration_seconds: null, manual: false, ...changes })
    const my = makeMy()
    const items = [
      item('bare', {}), item('manual', { manual: true }), item('tour', { manual: true, tour: 'quick' }),
      item('path', { manual: true, path: '/account' }), item('auto', { tour: 'quick' }), item('done', { manual: true, done: true, path: '/account' }),
    ]
    const wrapper = show(ShopHelpChecklist, setup({ my: { ...my, checklist: { ...my.checklist!, items } } }))
    const buttons = Object.fromEntries(items.map(({ id }) => [id, wrapper.get(`[data-item="${id}"]`).findAll('button').map(button => button.text())]))
    expect(buttons).toEqual({
      bare: [], manual: ['Mark as done'], tour: ['Show me', 'Mark as done'], path: ['Open', 'Mark as done'], auto: ['Show me'], done: [],
    })
  })

  it('is gone once completed or hidden, and stays hidden', async () => {
    const my = makeMy()
    expect(show(ShopHelpChecklist, setup({ my: { ...my, checklist: { ...my.checklist!, completed: true } } })).html()).toBe('<!--v-if-->')
    const world = setup({ my })
    const wrapper = show(ShopHelpChecklist, world)
    await wrapper.get('[data-shop-help-action="hide"]').trigger('click')
    expect(wrapper.html()).toBe('<!--v-if-->')
    const later = setup({ my, world: { session: world.world.session } })
    await later.help.start()
    expect(later.help.checklist.value).toBeNull()
    later.help.hideChecklist(false)
    expect(later.help.checklist.value).not.toBeNull()
  })
})

describe('ShopHelpWelcome', () => {
  const due = makeMy({ welcome: { enabled: true, seen: false } })

  it('opens once, traps the focus and writes that it was closed', async () => {
    const world = setup({ my: due })
    const before = document.body.appendChild(document.createElement('button'))
    before.focus()
    const wrapper = show(ShopHelpWelcome, world, { props: { tour: 'quick' }, slots: { default: '<a href="/x">Link</a>' } })
    await flushPromises()
    const dialog = wrapper.get('[role="dialog"]')
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(document.activeElement).toBe(dialog.element)
    const buttons = wrapper.findAll('button')
    const last = buttons.at(-1)!
    await dialog.trigger('keydown', { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(last.element)
    await dialog.trigger('keydown', { key: 'Tab' })
    expect(document.activeElement).toBe(buttons[0]!.element)
    await dialog.trigger('keydown', { key: 'Escape' })
    await flushPromises()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(document.activeElement).toBe(before)
    expect(document.documentElement.style.overflow).toBe('')
    expect(world.adapter.progress).toHaveBeenCalledExactlyOnceWith({ surface: 'shop', kind: 'welcome', ref: 'welcome', state: 'dismissed' })
    before.remove()
  })

  it('starts the tour it names once it is closed', async () => {
    const world = setup({ my: due })
    const begin = vi.spyOn(world.help.runner, 'begin').mockResolvedValue(true)
    const wrapper = show(ShopHelpWelcome, world, { props: { tour: 'quick' } })
    await flushPromises()
    await wrapper.findAll('button').at(-1)!.trigger('click')
    await flushPromises()
    expect(begin).toHaveBeenCalledOnce()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })

  it('stays closed when seen, on hold or while a tour runs', async () => {
    expect(show(ShopHelpWelcome, setup({ my: makeMy() })).html()).toBe('<!--v-if-->')
    const held = setup({ my: due })
    const wrapper = show(ShopHelpWelcome, held, { props: { hold: true } })
    await nextTick()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
    expect(held.help.welcomeOpen.value).toBe(false)
    await wrapper.setProps({ hold: false } as object)
    await nextTick()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(true)
    held.help.running.value = { key: 'x', title: '', step: 1, total: 1, preview: false, waiting: false }
    await nextTick()
    expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
  })
})

describe('on the server', () => {
  it('renders what was loaded there, without a browser', async () => {
    const { help } = setup({ my: makeMy({ welcome: { enabled: true, seen: false } }) })
    const app = createSSRApp({ render: () => [h(ShopHelp), h(ShopHelpChecklist), h(ShopHelpWelcome)] })
    app.provide(SHOP_HELP, help)
    const html = await renderToString(app)
    expect(html).toContain('1 of 4 done')
    expect(html).not.toContain('data-shop-help-toggle') // needs the script
    expect(html).not.toContain('role="dialog"')
  })
})
