import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { groupByPage, main, readExpected, readHeaders } from '../../src/check'

const run = async (argv: string[], env = {}) => {
  let out = ''
  let err = ''
  const code = await main(argv, env, { out: text => void (out += text), err: text => void (err += text) })
  return { code, out, err }
}

describe('the anchor check', () => {
  it('puts a step without a path on the page of the one before', () => {
    const pages = groupByPage([
      { tour: 'b', step: 1, anchor: 'x', path: null },
      { tour: 'a', step: 2, anchor: 'two', path: null },
      { tour: 'a', step: 1, anchor: 'one', path: '/cart' },
      { tour: 'a', step: 3, anchor: 'one', path: '/team' },
    ])
    expect([...pages].map(([path, anchors]) => [path, ...anchors])).toEqual([['/', 'x'], ['/cart', 'one', 'two'], ['/team', 'one']])
  })

  it('reads headers from the options over the environment, and never repeats one', () => {
    expect(readHeaders(['Authorization: Bearer a:b'], '{"authorization":"old","X-Tenant":"t"}')).toEqual({ 'authorization': 'Bearer a:b', 'x-tenant': 't' })
    expect(() => readHeaders(['topsecret'])).toThrow(/^(?!.*topsecret)/)
    expect(() => readHeaders([], '{topsecret')).toThrow(/^(?!.*topsecret)/)
  })

  it('reads the expected anchors from a file or an address', async () => {
    const folder = await mkdtemp(join(tmpdir(), 'shop-help-'))
    const file = join(folder, 'expected.json')
    await writeFile(file, '{"items":[{"tour":"a","step":1,"anchor":"x","path":"/"}]}')
    expect(await readExpected(file)).toHaveLength(1)
    await writeFile(file, '{"items":[{}]}')
    await expect(readExpected(file)).rejects.toThrow('anchor')
    const server = createServer((request, response) => {
      response.writeHead(request.headers.authorization === 'Bearer t' ? 200 : 401).end('{"items":[]}')
    })
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/expected`
    expect(await readExpected(url, { authorization: 'Bearer t' })).toEqual([])
    await expect(readExpected(url)).rejects.toThrow('answered 401')

    const empty = await run(['--base', 'http://127.0.0.1:1', '--expected', url], { SHOP_HELP_EXPECTED_HEADERS: '{"authorization":"Bearer t"}' })
    expect(empty.code).toBe(0)
    expect(JSON.parse(empty.out)).toEqual({ surface: 'shop', found: [], missing: [] })
    expect(empty.err).toContain('No anchors are expected')
    expect(empty.err).not.toContain('Bearer')
    server.close()
    await rm(folder, { recursive: true })
  })

  it('answers 2 when it cannot run', async () => {
    expect((await run([])).code).toBe(2)
    expect((await run(['--nope'])).code).toBe(2)
    expect((await run(['--base', 'shop', '--expected', 'x'])).err).toContain('--base')
    expect((await run(['--base', 'http://a.example', '--expected', '/does/not/exist'])).code).toBe(2)
    expect((await run(['--help'])).code).toBe(0)
  })
})
