import { createServer, request } from 'node:http'
import { connect, createServer as createTcp } from 'node:net'
import type { AddressInfo } from 'node:net'
import { afterEach, expect, it, describe } from 'vitest'
import { openGateway } from './gateway'
import type { Gateway } from './gateway'

const PUBLIC = '93.184.216.34'
const stops: (() => void)[] = []
afterEach(() => stops.splice(0).forEach((s) => s()))

async function rig(names: Record<string, string[]> = {}, maxBytes = 1_000_000) {
  const hits: string[] = []
  const site = createServer((req, res) => {
    hits.push(`${req.headers.host ?? ''}${req.url ?? ''}`)
    res.end('x'.repeat(req.url === '/big' ? 50_000 : 5))
  })
  await new Promise<void>((ok) => site.listen(0, '127.0.0.1', ok))
  const port = (site.address() as AddressInfo).port
  const asked: string[] = []
  const went: string[] = []
  const gateway = await openGateway({
    maxBytes,
    resolve: async (host) => {
      asked.push(host)
      const all = names[host]
      // Each look-up may give another answer.
      const address = all && (all.length > 1 ? all.shift() : all[0])
      if (!address) throw new Error('unknown')
      return [{ address, family: 4 }]
    },
    connectTo: (address) => {
      went.push(address)
      return connect({ host: '127.0.0.1', port })
    },
  })
  stops.push(
    () => void gateway.close(),
    () => site.close(),
  )
  return { gateway, hits, asked, went, port }
}
const get = (g: Gateway, url: string): Promise<{ status: number; size: number }> =>
  new Promise((ok) => {
    const at = new URL(g.address)
    const req = request({ host: at.hostname, port: at.port, path: url, agent: false }, (res) => {
      let size = 0
      res.on('data', (c: Buffer) => (size += c.length))
      res.on('close', () => ok({ status: res.statusCode ?? 0, size }))
    })
    req.on('error', () => ok({ status: 0, size: 0 }))
    req.end()
  })
const tunnel = (g: Gateway, target: string): Promise<number> =>
  new Promise((ok) => {
    const at = new URL(g.address)
    const req = request({ host: at.hostname, port: at.port, method: 'CONNECT', path: target })
    req.on('connect', (res, socket) => {
      socket.destroy()
      ok(res.statusCode ?? 0)
    })
    req.on('error', () => ok(0))
    req.end()
  })

describe('the gateway', () => {
  it('survives a site that answers nonsense', async () => {
    const site = createTcp((s) => s.end('HTTP/1.1 099 Odd\r\ncontent-length: 0\r\n\r\n'))
    await new Promise<void>((ok) => site.listen(0, '127.0.0.1', ok))
    const { port } = site.address() as AddressInfo
    const gateway = await openGateway({
      ...{ maxBytes: 1000, resolve: async () => [{ address: PUBLIC, family: 4 }] },
      connectTo: () => connect({ host: '127.0.0.1', port }),
    })
    stops.push(
      () => void gateway.close(),
      () => site.close(),
    )
    expect(await get(gateway, 'http://odd.test/')).toEqual({ status: 0, size: 0 })
  })
  it('lets a public page through, to the address it looked up', async () => {
    const r = await rig({ 'good.test': [PUBLIC] })
    expect(await get(r.gateway, 'http://good.test/a?b=1')).toEqual({ status: 200, size: 5 })
    expect(r.hits).toEqual(['good.test/a?b=1'])
    expect(r.went).toEqual([PUBLIC])
    expect(await tunnel(r.gateway, 'good.test:443')).toBe(200)
  })
  it.each([
    'http://127.0.0.1/',
    'http://localhost/',
    'http://[::1]/',
    'http://[::ffff:127.0.0.1]/',
    'http://2130706433/',
    'http://0x7f.1/',
    'http://169.254.169.254/latest/meta-data',
    'http://10.0.0.1/',
    'http://192.168.1.1/',
    'http://good.test:8080/',
    'http://inside.test/',
    'http://user:pw@good.test/',
    'ftp://good.test/',
    '/only-a-path',
  ])('refuses %s', async (url) => {
    const names = {
      'good.test': [PUBLIC],
      'inside.test': ['192.168.0.9'],
      localhost: ['127.0.0.1'],
    }
    const r = await rig(names)
    expect((await get(r.gateway, url)).status).toBe(403)
    const host = /^http:\/\/([^/]+)/.exec(url)?.[1]
    if (host && !host.includes('@'))
      expect(await tunnel(r.gateway, host.includes(':80') ? host : `${host}:443`)).toBe(403)
    expect(r.hits).toEqual([])
    expect(r.went).toEqual([])
  })
  it('refuses other ports in a tunnel', async () => {
    const r = await rig({ 'good.test': [PUBLIC] })
    for (const port of [22, 25, 8443, 0])
      expect(await tunnel(r.gateway, `good.test:${port}`)).toBe(403)
  })
  it('gives nothing to a name that is public first and private later', async () => {
    const r = await rig({ 'flip.test': [PUBLIC, '127.0.0.1'] })
    expect((await get(r.gateway, 'http://flip.test/')).status).toBe(200)
    expect((await get(r.gateway, 'http://flip.test/')).status).toBe(403)
    expect(r.went).toEqual([PUBLIC])
    expect(r.asked).toHaveLength(2)
  })
  it('stops everything once too much was loaded', async () => {
    const r = await rig({ 'good.test': [PUBLIC] }, 20_000)
    await get(r.gateway, 'http://good.test/big')
    expect(r.gateway.isFull()).toBe(true)
    expect((await get(r.gateway, 'http://good.test/')).status).not.toBe(200)
  })
  it('answers nothing after it is closed', async () => {
    const r = await rig({ 'good.test': [PUBLIC] })
    await r.gateway.close()
    expect((await get(r.gateway, 'http://good.test/')).status).toBe(0)
  })
})
