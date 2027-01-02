import { createServer, request } from 'node:http'
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http'
import { connect } from 'node:net'
import type { AddressInfo, Socket } from 'node:net'
import type { Duplex } from 'node:stream'
import { checkUrl, resolveChecked } from '../tools/packs/research/guard'
import type { Resolver } from '../tools/packs/research/guard'

export type GatewayDeps = {
  resolve: Resolver
  /** Opens the connection to the checked address; tests point it at a local server. */
  connectTo?: (address: string, port: number) => Socket
  /** Bytes one page visit may load and send, as they travel (compressed). */
  maxBytes: number
}
export type Gateway = {
  /** `http://127.0.0.1:<port>`, for the browser's `--proxy-server`. */
  address: string
  /** True once the visit loaded more than it may; nothing loads any more. */
  isFull: () => boolean
  close: () => Promise<void>
}

const NO = 'HTTP/1.1 403 Forbidden\r\ncontent-length: 0\r\nconnection: close\r\n\r\n'
/** Headers that belong to the hop between browser and gateway. */
const HOP = ['proxy-connection', 'proxy-authorization', 'connection', 'upgrade', 'keep-alive']

/**
 * The browser's only way out (spec 071): a proxy inside the app. Every connection, for pages, pictures, scripts and
 * redirects alike, follows the address rules of `research/guard.ts`: public addresses, ports 80 and 443. The name
 * is looked up once and the connection goes to that address, so a second answer cannot change it.
 */
export async function openGateway(d: GatewayDeps): Promise<Gateway> {
  const connectTo = d.connectTo ?? ((host, port) => connect({ host, port }))
  const open = new Set<Duplex>()
  let bytes = 0
  const isFull = (): boolean => bytes > d.maxBytes
  const keep = (s: Duplex): void => {
    open.add(s)
    s.on('error', () => undefined)
    s.on('close', () => open.delete(s))
  }
  const count = (chunk: Buffer): void => {
    bytes += chunk.length
    if (isFull()) for (const s of open) s.destroy()
  }
  const allowed = async (raw: string): Promise<{ url: URL; address: string } | undefined> => {
    const checked = checkUrl(raw)
    if (!checked.ok || isFull()) return undefined
    const at = await resolveChecked(checked.url, d.resolve)
    return at.ok ? { url: checked.url, address: at.address } : undefined
  }

  const plain = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const to = await allowed(req.url ?? '')
    if (to?.url.protocol !== 'http:') return void res.writeHead(403).end()
    const headers: IncomingHttpHeaders = { ...req.headers, host: to.url.host }
    for (const h of HOP) delete headers[h]
    const port = Number(to.url.port || 80)
    const out = request({
      ...{ method: req.method, path: `${to.url.pathname}${to.url.search}`, headers },
      createConnection: () => {
        const socket = connectTo(to.address, port)
        keep(socket)
        return socket
      },
    })
    out.on('error', () => (res.headersSent ? res.destroy() : res.writeHead(502).end()))
    out.on('response', (answer) => {
      answer.on('error', () => res.destroy())
      try {
        res.writeHead(answer.statusCode ?? 502, answer.headers)
      } catch {
        // A site may answer with a status or header Node refuses to pass on.
        answer.destroy()
        return void res.destroy()
      }
      answer.on('data', count)
      answer.pipe(res)
    })
    req.on('data', count)
    req.pipe(out)
  }

  const tunnel = async (req: IncomingMessage, client: Duplex, head: Buffer): Promise<void> => {
    keep(client)
    const port = /:(\d+)$/.exec(req.url ?? '')?.[1]
    const to = await allowed(`${port === '80' ? 'http' : 'https'}://${req.url ?? ''}`)
    if (!to) return void client.end(NO)
    const out = connectTo(to.address, Number(port))
    keep(out)
    out.on('connect', () => {
      client.write('HTTP/1.1 200 Connection Established\r\n\r\n')
      if (head.length) out.write(head)
      out.on('data', count)
      client.on('data', count)
      out.pipe(client)
      client.pipe(out)
    })
    out.on('close', () => client.destroy())
    client.on('close', () => out.destroy())
  }

  const server = createServer((req, res) => {
    plain(req, res).catch(() => res.destroy())
  })
  server.on('connection', keep)
  server.on('connect', (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    tunnel(req, socket, head).catch(() => socket.destroy())
  })
  server.on('upgrade', (_req, socket: Duplex) => socket.destroy())
  await new Promise<void>((ok, no) => {
    server.once('error', no)
    server.listen(0, '127.0.0.1', ok)
  })
  return {
    address: `http://127.0.0.1:${String((server.address() as AddressInfo).port)}`,
    isFull,
    close: () =>
      new Promise((ok) => {
        server.close(() => ok())
        for (const s of open) s.destroy()
      }),
  }
}
