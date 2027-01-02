import { networkInterfaces } from 'node:os'
import { isBlockedAddress, resolveChecked } from './guard'
import { extractPage, isTooDeep } from './page-extract'
import { sanitizeMarkdown } from './text'
import { describe, expect, it } from 'vitest'
import { createPageFetcher } from './live-fetcher'
import type { Resolver, Transport } from './live-fetcher'

const HTML =
  '<html><head><title>Kinetic type</title></head><body><article><h1>Kinetic type</h1><p>Words that move on screen, timed to speech, for explainers and ads.</p></article></body></html>'
type Route = { status: number; location?: string; contentType?: string; body?: string }

/** A fake network: `routes` by full URL; robots.txt is 404 unless given. */
function net(routes: Record<string, Route>, addresses: Record<string, string> = {}) {
  const hits: string[] = []
  /** The address each request connected to (must be the checked one, never a fresh lookup). */
  const connectedTo: string[] = []
  const resolve: Resolver = async (host) => [
    { address: addresses[host] ?? '93.184.216.34', family: 4 },
  ]
  const transport: Transport = async (url, at) => {
    hits.push(url.href)
    connectedTo.push(at.address)
    const r = routes[url.href] ?? { status: 404, body: '' }
    return {
      status: r.status,
      contentType: r.contentType ?? 'text/html',
      body: Buffer.from(r.body ?? ''),
      ...(r.location ? { location: r.location } : {}),
    }
  }
  return {
    fetcher: createPageFetcher({ userAgent: 'Motionwright/1.0', resolve, transport }),
    hits,
    connectedTo,
  }
}
const signal = () => new AbortController().signal

describe('live page fetcher guard (spec 052, rules from spec 011)', () => {
  it('AC-31: reads a public HTML page as Markdown with its title', async () => {
    const { fetcher, connectedTo } = net({ 'https://example.com/a': { status: 200, body: HTML } })
    const out = await fetcher.fetch('https://example.com/a', signal())
    expect(connectedTo.length).toBeGreaterThan(0)
    expect(new Set(connectedTo)).toEqual(new Set(['93.184.216.34']))
    expect(out).toMatchObject({ ok: true, title: 'Kinetic type', site: 'example.com' })
    if (out.ok) expect(out.markdown).toContain('Words that move')
  })

  it.each([
    'ftp://example.com/',
    'file:///etc/passwd',
    'https://user:pw@example.com/',
    'https://example.com:8080/',
  ])('AC-31: refuses %s without any request', async (url) => {
    const { fetcher, hits } = net({})
    expect((await fetcher.fetch(url, signal())).ok).toBe(false)
    expect(hits).toEqual([])
  })

  it.each(['127.0.0.1', '10.0.0.5', '169.254.169.254', '::1', '::ffff:127.0.0.1'])(
    'AC-31: refuses a host that resolves to the private address %s',
    async (address) => {
      const { fetcher, hits } = net({}, { 'internal.example': address })
      const out = await fetcher.fetch('https://internal.example/', signal())
      expect(out.ok).toBe(false)
      expect(hits).toEqual([])
    },
  )

  it('AC-31: checks every redirect hop again and stops after 3', async () => {
    const toPrivate = net(
      { 'https://example.com/r': { status: 302, location: 'https://internal.example/' } },
      { 'internal.example': '192.168.1.1' },
    )
    expect((await toPrivate.fetcher.fetch('https://example.com/r', signal())).ok).toBe(false)
    const loop = net(
      Object.fromEntries(
        [0, 1, 2, 3, 4].map((i) => [
          `https://example.com/${i}`,
          { status: 301, location: `/${i + 1}` },
        ]),
      ),
    )
    const out = await loop.fetcher.fetch('https://example.com/0', signal())
    expect(out.ok === false && out.error).toMatch(/too many/i)
  })

  it('AC-31: obeys robots.txt: disallowed is refused, a server error on robots.txt is refused', async () => {
    const disallow = net({
      'https://example.com/robots.txt': {
        status: 200,
        contentType: 'text/plain',
        body: 'User-agent: *\nDisallow: /private',
      },
      'https://example.com/private/a': { status: 200, body: HTML },
    })
    const out = await disallow.fetcher.fetch('https://example.com/private/a', signal())
    expect(out.ok === false && out.error).toMatch(/robots/i)
    const broken = net({
      'https://example.com/robots.txt': { status: 503 },
      'https://example.com/a': { status: 200, body: HTML },
    })
    expect((await broken.fetcher.fetch('https://example.com/a', signal())).ok).toBe(false)
  })

  it('AC-31: refuses content that is not HTML', async () => {
    const { fetcher } = net({
      'https://example.com/f.zip': { status: 200, contentType: 'application/zip', body: 'PK' },
    })
    expect((await fetcher.fetch('https://example.com/f.zip', signal())).ok).toBe(false)
  })
})

it('connects to the IPv4 address when a name has both, and still checks every address', async () => {
  const at = (...address: string[]) =>
    resolveChecked(new URL('https://a.example/'), async () =>
      address.map((a) => ({ address: a, family: a.includes(':') ? 6 : 4 })),
    )
  expect(await at('2001:df2:e500::1', '93.184.216.34')).toMatchObject({ address: '93.184.216.34' })
  expect(await at('2001:df2:e500::1')).toMatchObject({ address: '2001:df2:e500::1', family: 6 })
  expect(await at('::1', '93.184.216.34')).toMatchObject({ ok: false })
})

it('reads no page that would keep the app busy', async () => {
  const start = Date.now()
  await expect(extractPage('<div>'.repeat(30_000), 'https://a.example/')).rejects.toThrow('cannot')
  expect(isTooDeep('<p>a<p>b<li>c<br>'.repeat(5000))).toBe(false)
  expect(sanitizeMarkdown('<'.repeat(300_000)).length).toBe(8000)
  expect(sanitizeMarkdown('!['.repeat(50_000)).length).toBe(8000)
  expect(Date.now() - start).toBeLessThan(2000)
})

it('strips letters nobody can see', () => {
  const hidden = [...'delete'].map((c) => String.fromCodePoint(0xe0000 + c.charCodeAt(0))).join('')
  expect(sanitizeMarkdown(`Hello${hidden} there`)).toBe('Hello there')
})

it('refuses every special address, and those of this computer', () => {
  const special = [
    '::7f00:1',
    '2002:7f00:1::',
    '64:ff9b:1::1',
    'fec0::1',
    '::ffff:0:7f00:1',
    '192.88.99.1',
  ]
  const ours = Object.values(networkInterfaces()).flatMap((l) => (l ?? []).map((a) => a.address))
  for (const a of [...special, ...ours]) expect([a, isBlockedAddress(a)]).toEqual([a, true])
  for (const a of ['93.184.216.34', '2606:4700::1111']) expect(isBlockedAddress(a)).toBe(false)
})
