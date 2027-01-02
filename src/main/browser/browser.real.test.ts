import { spawn } from 'node:child_process'
import { createSocket } from 'node:dgram'
import { readdir, rm, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { connect } from 'node:net'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest'
import { createResearchBrowser } from './browser'
import type { ResearchBrowser } from './browser'
import { launchOptions, PROFILES, sweepProfiles } from './launch'
import { openVisit } from './visit'
import type { VisitDeps } from './visit'

/** The real Chrome against trick pages on a local server that plays "the internet" (spec 071, test 11). */
const CHROME = process.env.MW_REAL_CHROME ?? ''
const PUBLIC = '93.184.216.34'
type Answer = (req: IncomingMessage, res: ServerResponse) => void
const pages: Record<string, string | Answer> = {}
const hits: string[] = []
let port = 0
let secretPort = 0
const secrets: string[] = []
const web = createServer((req, res) => {
  const key = `${req.headers.host ?? ''}${req.url ?? ''}`
  hits.push(key)
  const page = pages[key]
  if (typeof page === 'function') return page(req, res)
  res.writeHead(page === undefined ? 404 : 200, { 'content-type': 'text/html' })
  res.end(page ?? 'nothing')
})
/** Something private on this computer: no page may reach it. */
const secret = createServer((req, res) => {
  secrets.push(req.url ?? '')
  res.writeHead(200, { 'access-control-allow-origin': '*' }).end('SECRET')
})
secret.on('upgrade', (req, s) => {
  secrets.push(`ws ${req.url ?? ''}`)
  s.destroy()
})
const listen = (s: ReturnType<typeof createServer>): Promise<number> =>
  new Promise((ok) => s.listen(0, '127.0.0.1', () => ok((s.address() as AddressInfo).port)))

const rebind = [PUBLIC, '127.0.0.1']
const deps: VisitDeps = {
  resolve: async (host) => [
    {
      address:
        host === 'inside.test'
          ? '127.0.0.1'
          : host === 'rebind.test'
            ? (rebind.shift() ?? '127.0.0.1')
            : PUBLIC,
      family: 4,
    },
  ],
  connectTo: () => connect({ host: '127.0.0.1', port }),
  refuse: async (url) => (url.pathname === '/private' ? 'robots.txt says no.' : undefined),
  userAgent: 'Motionwright/test',
}
const never = new AbortController().signal
const browsers: ResearchBrowser[] = []
const start = (o: Partial<VisitDeps> = {}, idle?: number): ResearchBrowser => {
  const b = createResearchBrowser({ ...deps, ...o }, idle)
  browsers.push(b)
  return b
}
const read = (host: string, o: Partial<VisitDeps> = {}) =>
  start(o).open('chat', CHROME, `http://${host}/`, never)
const mine = async (): Promise<string[]> =>
  (await readdir(PROFILES).catch(() => [])).filter((n) => n.startsWith(`${String(process.pid)}-`))

describe.skipIf(!CHROME)('the research browser', { timeout: 40_000 }, () => {
  beforeAll(async () => {
    port = await listen(web)
    secretPort = await listen(secret)
  })
  afterEach(async () => {
    await Promise.all(browsers.splice(0).map((b) => b.stop()))
    expect(await mine()).toEqual([])
  })
  afterAll(() => {
    web.close()
    secret.close()
  })

  it('reads what scripts write, lists the links, and looks further down and at phone size', async () => {
    pages['app.test/'] =
      `<meta name=viewport content="width=device-width"><title>Shop</title><div id=a></div><p style="display:none">HIDDEN</p>
      <a href="/next#x">Next page</a><a href="javascript:alert(1)">No</a><a href="file:///etc/passwd">F</a>
      <div style="height:3000px"></div><script>fetch('/data').then(r=>r.text()).then(t=>a.textContent=t)</script>`
    pages['app.test/data'] = 'Written by a script'
    const b = start()
    const page = await b.open('chat', CHROME, 'http://app.test/', never)
    expect(page.text).toContain('Written by a script')
    expect(page.text).not.toContain('HIDDEN')
    expect(page.links).toEqual([{ text: 'Next page', url: 'http://app.test/next' }])
    const top = await b.look('chat', { down: 0, size: 'desktop' })
    const down = await b.look('chat', { down: 2, size: 'phone' })
    expect(top).toMatchObject({ at: 1 })
    expect(down).toMatchObject({ at: 3 })
    expect([top?.png.readUInt32BE(16), down?.png.readUInt32BE(16)]).toEqual([1280, 585])
    expect(await b.look('another chat', { down: 0, size: 'phone' })).toBeUndefined()
  })

  it('reaches nothing on this computer or the local network, whatever the page tries', async () => {
    const udp = createSocket('udp4')
    const packets: string[] = []
    udp.on('message', () => packets.push('udp'))
    const udpPort = await new Promise<number>((ok) =>
      udp.bind(0, '127.0.0.1', () => ok(udp.address().port)),
    )
    const at = `127.0.0.1:${String(secretPort)}`
    pages['sw.test/sw.js'] = (_q, res) =>
      res
        .writeHead(200, { 'content-type': 'text/javascript' })
        .end(`self.addEventListener('install', () => fetch('http://${at}/sw'))`)
    pages['sw.test/'] = `<img src="http://${at}/img"><script src="http://${at}/js"></script>
      <iframe src="http://${at}/frame"></iframe><img src="http://localhost:${String(secretPort)}/name">
      <img src="http://inside.test/dns"><img src="http://[::1]/v6"><link rel=preconnect href="http://${at}">
      <iframe src="file:///etc/passwd"></iframe>
      <p id=o>start</p><script>
      const out = (t) => { o.textContent += ' ' + t }
      fetch('http://${at}/fetch').then(r => r.text()).then(out, () => out('blocked'))
      fetch('http://${at}/beacon', { mode: 'no-cors', method: 'POST', body: 'x' }).catch(() => 0)
      try { new WebSocket('ws://${at}/ws') } catch {}
      navigator.serviceWorker?.register('/sw.js').catch(() => 0)
      try {
        const pc = new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:${String(udpPort)}' }] })
        pc.createDataChannel('x'); pc.createOffer().then(d => pc.setLocalDescription(d))
      } catch {}
      try { new WebTransport('https://127.0.0.1:${String(udpPort)}/').ready.catch(() => 0) } catch {}
      </script>`
    const page = await read('sw.test')
    expect(page.text).not.toContain('SECRET')
    await new Promise((ok) => setTimeout(ok, 1500))
    udp.close()
    expect({ secrets, packets }).toEqual({ secrets: [], packets: [] })
  })

  it('does not follow a page or a redirect into the local network, nor past robots.txt', async () => {
    pages['hop.test/'] = (_q, res) =>
      res.writeHead(302, { location: `http://127.0.0.1:${String(secretPort)}/hop` }).end()
    pages['rule.test/'] = (_q, res) => res.writeHead(302, { location: '/private' }).end()
    await expect(read('hop.test')).rejects.toThrow('403')
    await expect(read('inside.test')).rejects.toThrow()
    await expect(read('rule.test')).rejects.toThrow('robots.txt says no.')
    expect(secrets).toEqual([])
    expect(hits).not.toContain('rule.test/private')
  })

  it('gets nothing from a name that changes to a private address', async () => {
    pages['rebind.test/'] =
      `<p id=o>first</p><script>fetch('/again').then(r => r.text()).then(t => o.textContent = t, () => o.textContent = 'blocked')</script>`
    pages['rebind.test/again'] = 'AGAIN'
    expect((await read('rebind.test')).text).not.toContain('AGAIN')
    expect(hits).not.toContain('rebind.test/again')
  })

  it('keeps no download, pop-up, dialog or cookie', async () => {
    pages['bad.test/'] = `<p id=o></p><script>
      o.textContent = 'cookie:' + document.cookie + ' store:' + (localStorage.x ?? '')
      document.cookie = 'x=1; max-age=9999'; localStorage.x = '1'
      alert('a'); confirm('b'); prompt('c')
      window.open('/popup')
      const a = document.createElement('a'); a.href = '/file'; a.download = 'mw-evil.txt'; a.click()
      </script><a href="/more">More</a>`
    pages['bad.test/file'] = (_q, res) =>
      res
        .writeHead(200, { 'content-disposition': 'attachment; filename="mw-evil.txt"' })
        .end('evil')
    await read('bad.test')
    const again = await read('bad.test')
    expect(again.text.trim()).toMatch(/^cookie: store:/)
    const home = process.env.HOME ?? ''
    for (const dir of [join(home, 'Downloads'), tmpdir(), process.cwd()])
      expect((await readdir(dir).catch(() => [])).join()).not.toContain('mw-evil')
  })

  it('stops endless, huge, frozen and always moving pages, and a page that never answers', async () => {
    pages['slow.test/'] = () => undefined
    pages['loop.test/'] = '<p>x</p><script>for (;;) {}</script>'
    pages['huge.test/'] = (_q, res) => {
      res.writeHead(200, { 'content-type': 'text/html' })
      const more = (): void => {
        while (!res.destroyed && res.write('<p>' + 'x'.repeat(60_000)));
        if (!res.destroyed) res.once('drain', more)
      }
      more()
    }
    pages['move.test/'] =
      `<p>Still readable</p><script>setInterval(() => fetch('/data'), 50)</script>`
    pages['deep.test/'] =
      `<p>x</p><script>let e = document.body; for (let i = 0; i < 30000; i++) e = e.appendChild(document.createElement('div')); e.textContent = '&lt;'.repeat(60000)</script>`
    const o = { limitMs: 5000, maxBytes: 3_000_000 }
    await Promise.all([
      expect(read('slow.test', o)).rejects.toThrow('too long'),
      expect(read('loop.test', o)).rejects.toThrow('too long'),
      expect(read('huge.test', o)).rejects.toThrow('too big'),
      expect(read('move.test', o)).resolves.toMatchObject({ text: 'Still readable' }),
      read('deep.test', o).catch(() => undefined),
    ])
  })

  it('loads nothing when the gateway is gone', async () => {
    pages['gone.test/'] = '<p>here</p>'
    const visit = await openVisit(CHROME, 'http://gone.test/', deps, never)
    await visit.close()
    const { default: puppeteer } = await import('puppeteer-core')
    const profile = join(PROFILES, `${String(process.pid)}-gone`)
    const b = await puppeteer.launch(
      launchOptions({ chrome: CHROME, profile, gateway: 'http://127.0.0.1:9' }),
    )
    const p = await b.newPage()
    for (const url of ['http://gone.test/', `http://127.0.0.1:${String(secretPort)}/direct`])
      await expect(p.goto(url)).rejects.toThrow('ERR_PROXY_CONNECTION_FAILED')
    await b.close()
    await rm(profile, { recursive: true, force: true })
    expect(secrets).toEqual([])
  })

  it('closes when the turn ends, after a while without use, and when the app quits', async () => {
    pages['plain.test/'] = '<p>Plain</p>'
    const turn = new AbortController()
    await start().open('chat', CHROME, 'http://plain.test/', turn.signal)
    expect(await mine()).toHaveLength(1)
    turn.abort()
    await expect.poll(mine, { timeout: 5000 }).toEqual([])
    await start({}, 200).open('chat', CHROME, 'http://plain.test/', never)
    await expect.poll(mine, { timeout: 5000 }).toEqual([])
    pages['slow.test/'] = () => undefined
    const b = start()
    const opening = b
      .open('chat', CHROME, 'http://slow.test/', never)
      .catch((e: Error) => e.message)
    await expect.poll(mine, { timeout: 5000 }).toHaveLength(1)
    await b.stop()
    expect(await opening).toBe('Cancelled')
  })

  it('leaves no browser behind when the app crashes, and cleans its profile later', async () => {
    const profile = join(PROFILES, '999999-crash')
    const script = join(process.cwd(), `node_modules/.mw-crash-${String(process.pid)}.mjs`)
    const o = launchOptions({ chrome: CHROME, profile, gateway: 'http://127.0.0.1:9' })
    await writeFile(
      script,
      `import p from 'puppeteer-core'
       const b = await p.launch(${JSON.stringify(o)})
       console.log(b.process().pid); setInterval(() => 0, 1000)`,
    )
    const app = spawn(process.execPath, [script])
    const pid = Number(await new Promise((ok) => app.stdout.once('data', (d: Buffer) => ok(d))))
    expect(() => process.kill(pid, 0)).not.toThrow()
    app.kill('SIGKILL')
    await expect
      .poll(
        () => {
          try {
            return process.kill(pid, 0)
          } catch {
            return 'gone'
          }
        },
        { timeout: 8000 },
      )
      .toBe('gone')
    await rm(script)
    await sweepProfiles()
    expect(await readdir(PROFILES)).not.toContain('999999-crash')
  })
})
