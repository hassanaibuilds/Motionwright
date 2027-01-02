import { BlockList, isIP } from 'node:net'
import { networkInterfaces } from 'node:os'

/**
 * Pure rules for reading a public page (spec 011, moved here by spec 052): address rules, a private-address
 * block and a redirect loop that runs the whole guard again on every hop.
 */

export const MAX_REDIRECTS = 3

const blocked = new BlockList()
for (const [net, bits] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10],
  ['127.0.0.0', 8],
  ['169.254.0.0', 16],
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const)
  blocked.addSubnet(net, bits, 'ipv4')
for (const [net, bits] of [
  ['::', 96],
  ['::ffff:0:0:0', 96],
  ['fc00::', 7],
  ['fe80::', 10],
  ['ff00::', 8],
  ['fec0::', 10],
  ['64:ff9b::', 96],
  ['64:ff9b:1::', 48],
  ['2001::', 32],
  ['2002::', 16],
] as const)
  blocked.addSubnet(net, bits, 'ipv6')

/** `::ffff:7f00:1` and `::ffff:127.0.0.1` are the IPv4 address 127.0.0.1; check that one. */
function unmap(address: string): string {
  const lower = address.toLowerCase()
  const dotted = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(lower)
  if (dotted?.[1]) return dotted[1]
  const hex = /^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/.exec(lower)
  if (hex?.[1] && hex[2]) {
    const n = (parseInt(hex[1], 16) << 16) | parseInt(hex[2], 16)
    return [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255].join('.')
  }
  return address
}

/** True for loopback, private, link-local, unique-local, carrier-grade NAT, multicast and similar addresses. */
export function isBlockedAddress(address: string): boolean {
  const plain = unmap(address.replace(/^\[|\]$/g, ''))
  const family = isIP(plain)
  if (family === 0) return true
  const kind = family === 4 ? 'ipv4' : 'ipv6'
  return blocked.check(plain, kind) || isOurs(plain, kind)
}

/** This computer's own public addresses, and the devices beside it (the same IPv6 /64). */
function isOurs(address: string, kind: 'ipv4' | 'ipv6'): boolean {
  const ours = new BlockList()
  for (const a of Object.values(networkInterfaces()).flatMap((list) => list ?? [])) {
    if (a.internal) continue // already in the list above
    if (a.family === 'IPv4') ours.addAddress(a.address, 'ipv4')
    else ours.addSubnet(a.address, 64, 'ipv6')
  }
  return ours.check(address, kind)
}

export type UrlCheck = { ok: true; url: URL } | { ok: false; error: string }

/** Only http(s) on ports 80 and 443, with no credentials. */
export function checkUrl(raw: string): UrlCheck {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return { ok: false, error: 'That is not a valid web address.' }
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:')
    return { ok: false, error: 'Only http and https addresses can be read.' }
  if (!url.hostname) return { ok: false, error: 'That is not a valid web address.' }
  if (url.username || url.password)
    return { ok: false, error: 'Addresses with a user name or password are not read.' }
  if (url.port && url.port !== '80' && url.port !== '443')
    return { ok: false, error: 'Only the standard web ports are read.' }
  return { ok: true, url }
}

export type Resolved = { address: string; family: 4 | 6 }
export type Resolver = (host: string) => Promise<{ address: string; family: number }[]>
export type ResolveCheck = ({ ok: true } & Resolved) | { ok: false; error: string }

const PRIVATE = 'That address points to a private or local network, so it is not read.'

/** Looks the host up once and checks every address; the request must connect to the returned one. */
export async function resolveChecked(url: URL, resolve: Resolver): Promise<ResolveCheck> {
  const host = url.hostname.replace(/^\[|\]$/g, '')
  const literal = isIP(host)
  let found: { address: string; family: number }[]
  if (literal) found = [{ address: host, family: literal }]
  else
    try {
      found = await resolve(host)
    } catch {
      return { ok: false, error: 'That address could not be found.' }
    }
  // Many networks have no IPv6 although names have such an address; connecting to it would hang.
  const first = found.find((f) => f.family === 4) ?? found[0]
  if (!first) return { ok: false, error: 'That address could not be found.' }
  if (found.some((f) => isBlockedAddress(f.address))) return { ok: false, error: PRIVATE }
  return { ok: true, address: first.address, family: isIP(first.address) === 6 ? 6 : 4 }
}

export type Hop<T> =
  | { kind: 'done'; value: T }
  | { kind: 'redirect'; location: string }
  | { kind: 'fail'; error: string }

export type Followed<T> = { ok: true; value: T; finalUrl: string } | { ok: false; error: string }

/** Runs `hop` for the url and for each redirect, up to 3, applying the whole guard before each hop. */
export async function followGuarded<T>(
  start: string,
  io: { resolve: Resolver; hop: (url: URL, at: Resolved) => Promise<Hop<T>> },
): Promise<Followed<T>> {
  let next = start
  for (let hops = 0; hops <= MAX_REDIRECTS; hops++) {
    const checked = checkUrl(next)
    if (!checked.ok) return checked
    const at = await resolveChecked(checked.url, io.resolve)
    if (!at.ok) return at
    const result = await io.hop(checked.url, at)
    if (result.kind === 'done') return { ok: true, value: result.value, finalUrl: checked.url.href }
    if (result.kind === 'fail') return { ok: false, error: result.error }
    try {
      next = new URL(result.location, checked.url).href
    } catch {
      return { ok: false, error: 'The page sent a broken redirect.' }
    }
  }
  return { ok: false, error: 'The page redirected too many times.' }
}
