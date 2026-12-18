// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { RUN_KEY } from '../../src/runtime/runner'
import { createStore } from '../../src/runtime/store'
import { click, key, makeMy, makeStep, makeTour, setup, type MockAdapter } from './setup'

const PAGES = { '/quick': ['a', 'b'], '/cart': ['c'] }
const states = (adapter: MockAdapter) => adapter.progress.mock.calls.map(([entry]) => `${entry.state}:${entry.step}`)
const at = (help: ReturnType<typeof setup>['help'], step: number) => vi.waitFor(() => expect(help.running.value).toMatchObject({ step, waiting: false }))
const ended = (help: ReturnType<typeof setup>['help']) => vi.waitFor(() => expect(help.running.value).toBeNull())

let open: ReturnType<typeof setup> | undefined
const make = (...args: Parameters<typeof setup>) => (open = setup(...args))
afterEach(() => {
  open?.help.stopTour()
  window.history.replaceState(null, '', '/')
})

describe('walking a tour', () => {
  it('goes to the pages, shows each step and reports started and completed', async () => {
    const { help, stage, adapter } = make({ world: { pages: PAGES } })
    await help.reload()
    expect(await help.startTour('quick')).toBe(true)
    await at(help, 1)
    expect(adapter.navigate).toHaveBeenCalledExactlyOnceWith('/quick')
    expect(stage.card).toMatchObject({ title: 'Title 1', progress: 'Step 1 of 3', first: true, last: false })
    stage.card!.next()
    await at(help, 2)
    stage.card!.next()
    await at(help, 3)
    expect(adapter.navigate).toHaveBeenLastCalledWith('/cart')
    expect(stage.card).toMatchObject({ first: false, last: true })
    stage.card!.next()
    await ended(help)
    expect(stage.card).toBeNull()
    await vi.waitFor(() => expect(states(adapter)).toEqual(['started:1', 'completed:3']))
    expect(adapter.progress.mock.calls[0]).toEqual([{ surface: 'shop', kind: 'tour', ref: 'quick', state: 'started', step: 1 }])
    await vi.waitFor(() => expect(adapter.load).toHaveBeenCalledTimes(2)) // the checklist may have moved on
  })

  it('goes back over a page change to the page the earlier step was on', async () => {
    const { help, stage, world } = make({ world: { pages: PAGES } })
    await help.startTour('quick')
    for (const step of [1, 2]) {
      await at(help, step)
      stage.card!.next()
    }
    await at(help, 3)
    stage.card!.previous()
    await at(help, 2)
    expect(world.path).toBe('/quick')
  })

  it('leaves out a step whose anchor is missing, both ways, and says so', async () => {
    const { help, stage, adapter } = make({ world: { pages: { '/quick': ['a'], '/cart': ['c'] } } })
    await help.startTour('quick')
    await at(help, 1)
    stage.card!.next()
    await at(help, 3)
    expect(adapter.onMissingAnchor).toHaveBeenCalledExactlyOnceWith({ surface: 'shop', tour: 'quick', step: 2, anchor: 'b', path: null, preview: false })
    stage.card!.previous()
    await at(help, 1)
  })

  it('completes when only the rest is missing, and stays when nothing is there further back', async () => {
    const { help, stage, adapter } = make({ world: { pages: { '/quick': ['b'] } } })
    await help.startTour('quick')
    await at(help, 2)
    stage.card!.previous()
    await vi.waitFor(() => expect(stage.show).toHaveBeenCalledTimes(2))
    await at(help, 2)
    stage.card!.next()
    await ended(help)
    expect(states(adapter)).toEqual(['started:2', 'completed:2'])
  })

  it('writes nothing and says so when no step can be shown', async () => {
    const { help, adapter } = make()
    await help.startTour('quick')
    await ended(help)
    expect(adapter.progress).not.toHaveBeenCalled()
    expect(help.notice.value).toBe('This tour is not available right now.')
  })

  it('counts the furthest step when the person stops', async () => {
    const { help, stage, adapter } = make({ world: { pages: PAGES } })
    await help.reload()
    await help.startTour('quick')
    await at(help, 1)
    stage.card!.next()
    await at(help, 2)
    stage.card!.previous()
    await at(help, 1)
    stage.card!.skip()
    await ended(help)
    await vi.waitFor(() => expect(states(adapter)).toEqual(['started:1', 'abandoned:2']))
    await vi.waitFor(() => expect(help.my.value!.tours[0]!.state).toBe('abandoned'))
  })

  it('never runs two at once', async () => {
    const { help } = make({ world: { pages: PAGES } })
    const answers = await Promise.all([help.startTour('quick'), help.startTour('quick')])
    expect(answers).toEqual([true, false])
    expect(await help.startTour('team')).toBe(false)
  })

  it('never follows a path to another site', async () => {
    const { help, adapter } = make({
      world: { pages: { '/': ['a'] } },
      adapter: { tour: async () => makeTour([makeStep(1, 'a', '//evil.example')], { start_path: 'https://evil.example' }) },
    })
    await help.startTour('quick')
    await at(help, 1)
    expect(adapter.navigate).not.toHaveBeenCalled()
  })

  it('leaves the step out when the page cannot be reached', async () => {
    const { help, stage } = make({ world: { path: '/quick', pages: PAGES }, adapter: { navigate: async () => { throw new Error('offline') } } })
    await help.startTour('quick')
    await at(help, 1)
    stage.card!.next()
    await at(help, 2)
    stage.card!.next()
    await vi.waitFor(() => expect(help.running.value).toBeNull(), 5000)
  }, 10_000)
})

describe('the keyboard', () => {
  it('moves with the arrows and ends with Escape', async () => {
    const { help } = make({ world: { pages: PAGES } })
    await help.startTour('quick')
    await at(help, 1)
    key('ArrowRight')
    await at(help, 2)
    key('ArrowLeft')
    await at(help, 1)
    key('Escape')
    await ended(help)
    key('ArrowRight')
    expect(help.running.value).toBeNull()
  })

  it('leaves the arrows to a field', async () => {
    const { help } = make({ world: { pages: PAGES } })
    await help.startTour('quick')
    await at(help, 1)
    const input = document.body.appendChild(document.createElement('input'))
    key('ArrowRight', input)
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(help.running.value!.step).toBe(1)
    input.remove()
  })
})

describe('a step the person does themselves', () => {
  const steps = [{ ...makeStep(1, 'rows', '/list'), advance: 'click' as const }, makeStep(2, 'detail'), makeStep(3, 'more')]
  const clickTour = (world: Parameters<typeof setup>[0] = {}) => make({
    ...world, world: { path: '/list', pages: { '/list': ['rows'], '/detail/7': ['detail', 'more'] }, ...world.world },
    adapter: { tour: async () => makeTour(steps, { start_path: '/list' }), ...world.adapter },
  })
  const pause = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

  it('has no next, waits past every limit for the next element and goes on', async () => {
    const { help, stage, world, adapter } = clickTour()
    await help.startTour('quick')
    await at(help, 1)
    expect(stage.card!.click).toBe(true)
    key('ArrowRight')
    click('elsewhere')
    click('rows', { metaKey: true })
    await pause(30)
    expect(help.running.value).toMatchObject({ step: 1, waiting: false })
    click('rows')
    await pause(500) // anchorTimeout is 150
    expect(help.running.value).toMatchObject({ step: 1, waiting: true })
    expect(stage.line).toMatchObject({ text: 'The tour is running. It goes on as soon as the next step is there.', progress: 'Step 1 of 3' })
    help.runner.departing()
    world.path = '/detail/7'
    help.runner.leaving()
    await pause(100)
    expect(help.running.value!.step).toBe(1)
    help.runner.arrived()
    await at(help, 2)
    expect(stage.line).toBeNull()
    expect(adapter.onMissingAnchor).not.toHaveBeenCalled()
  })

  it('goes back to the list, and from a later step to the page the click led to', async () => {
    const { help, stage, world } = clickTour()
    await help.startTour('quick')
    await at(help, 1)
    click('rows')
    world.path = '/detail/7'
    await at(help, 2)
    stage.card!.next()
    await at(help, 3)
    stage.card!.previous()
    await at(help, 2)
    expect(world.path).toBe('/detail/7')
    stage.card!.next()
    await at(help, 3)
    world.path = '/detail/7/elsewhere'
    world.pages['/detail/7/elsewhere'] = ['more']
    stage.card!.previous()
    await at(help, 2)
    expect(world.path).toBe('/detail/7')
    stage.card!.previous()
    await at(help, 1)
    expect(world.path).toBe('/list')
  })

  it('shows the step again when the person goes back while it waits, and ends with Escape', async () => {
    const { help, stage, adapter } = clickTour()
    await help.startTour('quick')
    await at(help, 1)
    click('rows')
    await vi.waitFor(() => expect(stage.line).not.toBeNull())
    stage.line!.back!.act()
    await at(help, 1)
    click('rows')
    await vi.waitFor(() => expect(stage.line).not.toBeNull())
    key('Escape')
    await ended(help)
    expect(states(adapter)).toEqual(['started:1', 'abandoned:1'])
  })

  it('goes on after a full page load, however slow', async () => {
    const first = clickTour()
    await first.help.startTour('quick')
    await at(first.help, 1)
    click('rows')
    expect(createStore(() => first.world.session).get(RUN_KEY)).toMatchObject({ phase: 'clicked', index: 0 })
    const second = setup({ world: { path: '/detail/7', pages: {}, session: first.world.session }, adapter: { tour: async () => makeTour(steps) } })
    void second.help.start()
    await pause(500)
    expect(second.help.running.value).toMatchObject({ step: 1, waiting: true })
    second.world.pages['/detail/7'] = ['detail']
    await at(second.help, 2)
    expect(states(second.adapter)).toEqual([])
    second.help.stopTour()
  })

  it('completes with the click on the last step', async () => {
    const { help, adapter, world } = clickTour({ adapter: { tour: async () => makeTour([steps[0]!]) } })
    await help.startTour('quick')
    await at(help, 1)
    click('rows')
    await ended(help)
    await vi.waitFor(() => expect(createStore(() => world.session).get(RUN_KEY)).toBeNull())
    expect(states(adapter)).toEqual(['started:1', 'completed:1'])
  })
})

describe('a press before the step is there', () => {
  it('counts once', async () => {
    const pages: Record<string, string[]> = { '/quick': ['a'], '/cart': ['c'] }
    const { help, stage } = make({ world: { pages }, options: { anchorTimeout: 2000 } })
    await help.startTour('quick')
    await at(help, 1)
    const { next } = stage.card!
    next()
    next()
    next()
    setTimeout(() => pages['/quick']!.push('b'), 100)
    await at(help, 3) // over step 2, and not further
    await new Promise(resolve => setTimeout(resolve, 50))
    expect(help.running.value!.step).toBe(3)
  })

  it('gives a new page the whole time, not the moment of a settled one', async () => {
    const pages: Record<string, string[]> = { '/quick': ['a'], '/cart': ['c'] }
    const { help, stage, adapter } = make({ world: { pages }, options: { anchorTimeout: 4000 } })
    await help.startTour('quick')
    await at(help, 1)
    help.runner.arrived()
    stage.card!.next()
    setTimeout(() => pages['/quick']!.push('b'), 2000)
    await vi.waitFor(() => expect(help.running.value).toMatchObject({ step: 2, waiting: false }), 3500)
    expect(adapter.onMissingAnchor).not.toHaveBeenCalled()
  })
})

describe('what is written', () => {
  it('writes nothing for a preview', async () => {
    const { help, stage, adapter } = make({ world: { pages: PAGES }, adapter: { tour: vi.fn(async () => makeTour([makeStep(1, 'a')], { preview: true })) } })
    await help.startTour('quick', { preview: 'token' })
    expect(adapter.tour).toHaveBeenCalledWith('quick', { surface: 'shop', lang: 'en', preview: 'token' })
    await at(help, 1)
    expect(stage.card!.progress).toBe('Preview · Step 1 of 1')
    stage.card!.next()
    await ended(help)
    expect(adapter.progress).not.toHaveBeenCalled()
  })

  it('says when a sales user acts and whether it counts', async () => {
    const { help, adapter } = make({ world: { pages: PAGES }, adapter: { acting: () => true } })
    await help.reload()
    expect(adapter.load).toHaveBeenCalledWith({ surface: 'shop', lang: 'en', acting: true })
    await help.startTour('quick', { counts: true })
    await at(help, 1)
    expect(adapter.progress).toHaveBeenLastCalledWith(expect.objectContaining({ acting: true, counts: true }))
  })

  it('keeps the state on screen when nothing was stored or the write failed', async () => {
    for (const progress of [async () => ({ stored: false }), async () => { throw new Error('offline') }]) {
      const { help } = make({ world: { pages: PAGES }, adapter: { progress } })
      await help.reload()
      await help.startTour('quick')
      await at(help, 1)
      help.stopTour()
      await nextTick()
      expect(help.my.value!.tours[0]!.state).toBeNull()
    }
  })

  it('never takes back a completed tour', async () => {
    const { help } = make({ world: { pages: PAGES }, adapter: { tour: async () => makeTour([makeStep(1, 'a')], { key: 'team' }) } })
    await help.reload()
    await help.startTour('team')
    await at(help, 1)
    help.stopTour()
    await new Promise(resolve => setTimeout(resolve, 10))
    expect(help.my.value!.tours[1]!.state).toBe('completed')
  })
})

describe('a full page load in the middle', () => {
  it('goes on at the step the tour was going to', async () => {
    const first = make({ world: { pages: PAGES, path: '/quick' }, adapter: { navigate: () => new Promise(() => {}) } })
    await first.help.startTour('quick', { counts: true })
    await at(first.help, 1)
    first.stage.card!.next()
    await at(first.help, 2)
    first.stage.card!.next()
    await vi.waitFor(() => expect(createStore(() => first.world.session).get(RUN_KEY)).toMatchObject({ phase: 'moving', index: 2, counts: true }))

    const second = setup({ world: { pages: PAGES, path: '/cart', session: first.world.session } })
    await second.help.start()
    await at(second.help, 3)
    second.stage.card!.next()
    await ended(second.help)
    expect(states(second.adapter)).toEqual(['completed:3'])
    expect(createStore(() => first.world.session).get(RUN_KEY)).toBeNull()
  })

  it('shows the same step after a reload, and ends when the person went elsewhere', async () => {
    const session = setup().world.session
    const run = (path: string, index: number) => createStore(() => session).set(RUN_KEY, { key: 'quick', index, direction: 1, reached: index + 1, phase: 'showing', path })
    run('/quick', 1)
    const again = make({ world: { pages: PAGES, path: '/quick', session } })
    await again.help.start()
    await at(again.help, 2)
    expect(states(again.adapter)).toEqual([])
    again.help.stopTour()

    run('/quick', 1)
    const onward = make({ world: { pages: PAGES, path: '/cart', session } })
    await onward.help.start()
    await at(onward.help, 3)
    onward.help.stopTour()

    run('/quick', 0)
    const elsewhere = make({ world: { pages: PAGES, path: '/other', session } })
    await elsewhere.help.start()
    await vi.waitFor(() => expect(states(elsewhere.adapter)).toEqual(['abandoned:1']))
    expect(elsewhere.help.running.value).toBeNull()
  })

  it('runs without a storage', async () => {
    const { help, stage } = make({ world: { pages: PAGES }, env: { session: createStore(() => { throw new Error('denied') }), local: createStore(() => { throw new Error('denied') }) } })
    await help.start()
    await help.startTour('quick')
    await at(help, 1)
    stage.card!.next()
    await at(help, 2)
  })
})

describe('the person goes to another page', () => {
  it('goes on when the next step is there, else ends the tour', async () => {
    const { help, world, stage, adapter } = make({ world: { pages: PAGES } })
    await help.startTour('quick')
    await at(help, 1)
    stage.card!.next()
    await at(help, 2)
    world.path = '/cart'
    help.runner.leaving()
    expect(stage.card).toBeNull()
    help.runner.arrived()
    await at(help, 3)
    world.path = '/other'
    help.runner.leaving()
    help.runner.arrived()
    await ended(help)
    expect(states(adapter)).toEqual(['started:1', 'abandoned:3'])
  })
})

describe('a link', () => {
  const visit = (address: string, changes: Parameters<typeof setup>[0] = {}) => {
    window.history.replaceState(null, '', address)
    return make({ ...changes, world: { path: '/quick', pages: PAGES, address, ...changes.world } })
  }

  it('starts the tour and cleans the address', async () => {
    const { help, world, adapter } = visit('/quick?a=1&tour=quick&tour_preview=tok#here')
    await help.start()
    await at(help, 1)
    expect(world.address).toBe('/quick?a=1#here')
    expect(adapter.tour).toHaveBeenCalledExactlyOnceWith('quick', { surface: 'shop', lang: 'en', preview: 'tok' })
  })

  it('waits for the sign-in when a guest may not read the tour', async () => {
    let signedIn = false
    const { help, adapter } = visit('/quick?tour=quick', { adapter: {
      load: vi.fn(async () => makeMy({ audience: signedIn ? 'contact' : 'guest' })),
      tour: vi.fn(async () => {
        if (!signedIn) throw Object.assign(new Error('no'), { statusCode: 404 })
        return makeTour([makeStep(1, 'a')])
      }),
    } })
    await help.start()
    await vi.waitFor(() => expect(adapter.tour).toHaveBeenCalledOnce())
    expect(help.running.value).toBeNull()
    expect(help.notice.value).toBe('')
    signedIn = true
    await help.reload()
    await at(help, 1)
    help.stopTour()
    await help.reload()
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(adapter.tour).toHaveBeenCalledTimes(2)
  })

  it('also after a page load of the sign-in, but not for longer than its lifetime', async () => {
    const { help, world } = visit('/quick?tour=quick', { adapter: { load: async () => makeMy({ audience: 'guest' }), tour: async () => null } })
    await help.start()
    await new Promise(resolve => setTimeout(resolve, 20))
    window.history.replaceState(null, '', '/quick')

    const late = setup({ world: { ...world }, options: { pendingMinutes: -1 } })
    const copy = world.session.getItem('shop-help:pending')!
    await late.help.start()
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(late.help.running.value).toBeNull()

    world.session.setItem('shop-help:pending', copy)
    const inTime = make({ world: { ...world } })
    await inTime.help.start()
    await at(inTime.help, 1)
  })

  it('says so when a signed-in person may not read it, once', async () => {
    const { help, adapter } = visit('/quick?tour=nope', { adapter: { tour: vi.fn(async () => null) } })
    await help.start()
    await vi.waitFor(() => expect(help.notice.value).toBe('This tour is not available right now.'))
    await help.reload()
    expect(adapter.tour).toHaveBeenCalledOnce()
  })

  it('beats a tour that was under way', async () => {
    const session = setup().world.session
    createStore(() => session).set(RUN_KEY, { key: 'old', index: 1, direction: 1, reached: 2, phase: 'showing', path: '/quick' })
    const { help, adapter } = visit('/quick?tour=quick', { world: { session } })
    await help.start()
    await at(help, 1)
    expect(adapter.tour).toHaveBeenCalledExactlyOnceWith('quick', expect.anything())
  })
})

describe('a welcome dialog', () => {
  it('holds a tour back until it is closed', async () => {
    const { help, adapter } = make({ world: { pages: PAGES }, adapter: { load: async () => makeMy({ welcome: { enabled: true, seen: false } }) } })
    help.welcomeFrames.value = 1
    await help.reload()
    const start = help.startTour('quick')
    await new Promise(resolve => setTimeout(resolve, 20))
    expect(help.running.value).toBeNull()
    await help.dismissWelcome()
    expect(await start).toBe(true)
    expect(adapter.progress).toHaveBeenNthCalledWith(1, { surface: 'shop', kind: 'welcome', ref: 'welcome', state: 'dismissed' })
  })
})

describe('reading', () => {
  it('only takes the latest answer', async () => {
    const answers: ((value: ReturnType<typeof makeMy>) => void)[] = []
    const { help } = make({ adapter: { load: () => new Promise(resolve => answers.push(resolve)) } })
    const [first, second] = [help.reload(), help.reload()]
    answers[1]!(makeMy({ audience: 'contact' }))
    answers[0]!(makeMy({ audience: 'guest' }))
    await Promise.all([first, second])
    expect(help.my.value!.audience).toBe('contact')
  })

  it('reads again when the language changes', async () => {
    const { help, adapter, locale } = make()
    await help.start()
    locale.value = 'de-AT'
    await nextTick()
    expect(adapter.load).toHaveBeenLastCalledWith({ surface: 'shop', lang: 'de', acting: false })
    expect(help.labels.value.help).toBe('Hilfe')
  })

  it('draws nothing when the load fails, and nothing at all when switched off', async () => {
    const failing = make({ adapter: { load: async () => { throw new Error('offline') } } })
    await failing.help.start()
    expect(failing.help.visible.value).toBe(false)
    expect(failing.help.error.value).toBeInstanceOf(Error)
    const off = make({ options: { enabled: false } })
    await off.help.start()
    expect(off.adapter.load).not.toHaveBeenCalled()
    expect(await off.help.startTour('quick')).toBe(false)
  })
})
