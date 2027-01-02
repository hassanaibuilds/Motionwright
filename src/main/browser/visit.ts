import type { CDPSession, HTTPRequest, Page } from 'puppeteer-core'
import type { z } from 'zod'
import { MAX_PREVIEW_BYTES } from '@shared/tools/platform'
import type { GatewayDeps } from './gateway'
import { launch } from './launch'
import { RawPage, READ_PAGE, Scrolled, scrollTo } from './read-script'

export type VisitDeps = Omit<GatewayDeps, 'maxBytes'> & {
  maxBytes?: number
  /** Milliseconds one page may take. */
  limitMs?: number
  /** Says why a page may not be read by automated tools (robots.txt), or nothing. */
  refuse: (url: URL, signal: AbortSignal) => Promise<string | undefined>
  /** Added to the browser's own name: we do not hide that we are automated. */
  userAgent: string
}
export const MAX_BYTES = 30 * 1024 * 1024
export const LIMIT_MS = 30_000
const SETTLE_MS = 6000 // for its scripts, once the page is there
const SIZES = {
  desktop: { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false },
  phone: { width: 390, height: 844, deviceScaleFactor: 1.5, mobile: true },
} as const
export type LookAt = { down: number; size: keyof typeof SIZES }

export class VisitError extends Error {}
const stopped = (why: string): string => `The page ${why}, so it was stopped.`
const [TOO_BIG, TOO_LONG] = [stopped('is too big'), stopped('took too long')]

/** `url`: where the page is now; it may have moved by itself. */
export type Seen = { png: Buffer; url: string; at: number; of: number }
export type Visit = {
  page: RawPage
  look: (o: LookAt) => Promise<Seen>
  close: () => Promise<void>
}

/** Runs code beside the page's scripts, out of their reach. */
async function ask<T>(page: Page, cdp: CDPSession, code: string, shape: z.ZodType<T>): Promise<T> {
  const frameId = (await cdp.send('Page.getFrameTree')).frameTree.frame.id
  const world = { frameId, worldName: 'motionwright' }
  const { executionContextId: contextId } = await cdp.send('Page.createIsolatedWorld', world)
  const r = await cdp.send('Runtime.evaluate', {
    ...{ expression: code, contextId, returnByValue: true },
  })
  const got = shape.safeParse(r.result.value)
  if (!got.success) throw new VisitError('The page could not be read.')
  return got.data
}

/** Every new main address asks robots.txt first; the gateway checks where each connection goes. */
async function guard(page: Page, d: VisitDeps, signal: AbortSignal, no: (why: string) => void) {
  await page.setRequestInterception(true)
  const check = async (r: HTTPRequest): Promise<void> => {
    if (r.isNavigationRequest() && r.frame() === page.mainFrame() && /^https?:/.test(r.url())) {
      const why = await d.refuse(new URL(r.url()), signal)
      if (why) {
        no(why)
        return r.abort('blockedbyclient')
      }
    }
    return r.continue()
  }
  page.on('request', (r) => void check(r).catch(() => undefined))
  page.on('dialog', (dialog) => void dialog.dismiss().catch(() => undefined))
}

/** Opens one page in a browser of its own. Throws `VisitError` with plain words; then nothing is left open. */
export async function openVisit(
  chrome: string,
  url: string,
  d: VisitDeps,
  signal: AbortSignal,
): Promise<Visit> {
  signal.throwIfAborted()
  const limit = d.limitMs ?? LIMIT_MS
  const maxBytes = d.maxBytes ?? MAX_BYTES
  const run = await launch(chrome, { ...d, maxBytes })
  /** Ends the browser when the time is over or the turn stops: a frozen page answers nothing any more. */
  const within = async <T>(ms: number, work: () => Promise<T>): Promise<T> => {
    let timer: NodeJS.Timeout | undefined
    let stop = (): void => undefined
    const over = new Promise<never>((_, no) => {
      timer = setTimeout(() => no(new VisitError(TOO_LONG)), ms)
      stop = () => no(new VisitError('Cancelled'))
      if (signal.aborted) stop()
      signal.addEventListener('abort', stop, { once: true })
    })
    try {
      return await Promise.race([work(), over])
    } catch (e) {
      await run.close()
      if (run.gateway.isFull()) throw new VisitError(TOO_BIG, { cause: e })
      throw e
    } finally {
      clearTimeout(timer)
      signal.removeEventListener('abort', stop)
    }
  }

  const { page, cdp, read } = await within(limit, async () => {
    const until = Date.now() + limit
    const page = (await run.browser.pages())[0] ?? (await run.browser.newPage())
    run.browser.on('targetcreated', (t) => {
      if (t.type() === 'page')
        void t
          .page()
          .then((p) => (p && p !== page ? p.close() : undefined))
          .catch(() => undefined)
    })
    const cdp = await page.createCDPSession()
    await cdp.send('Network.enable')
    await cdp.send('Network.setBypassServiceWorker', { bypass: true })
    await page.setUserAgent({ userAgent: `${await run.browser.userAgent()} ${d.userAgent}` })
    let refused: string | undefined
    await guard(page, d, signal, (why) => (refused ??= why))
    const answer = await page
      .goto(url, { waitUntil: 'domcontentloaded', timeout: limit })
      .catch((e: unknown) => {
        throw new VisitError(refused ?? 'The page could not be loaded.', { cause: e })
      })
    const status = answer?.status() ?? 200
    if (status >= 400) throw new VisitError(`The page answered with status ${String(status)}.`)
    const timeout = Math.max(1, Math.min(SETTLE_MS, until - Date.now() - 2000))
    await page.waitForNetworkIdle({ idleTime: 500, timeout }).catch(() => undefined)
    if (run.gateway.isFull()) throw new VisitError(TOO_BIG)
    const read = await ask(page, cdp, READ_PAGE, RawPage)
    if (!/^https?:/.test(read.url)) throw new VisitError('The page could not be loaded.')
    return { page, cdp, read }
  })

  return {
    page: read,
    look: ({ down, size }) =>
      within(limit, async () => {
        await cdp.send('Emulation.setDeviceMetricsOverride', SIZES[size])
        await new Promise((ok) => setTimeout(ok, 300))
        const where = await ask(page, cdp, scrollTo(down), Scrolled)
        await new Promise((ok) => setTimeout(ok, 900))
        const shoot = async (): Promise<Buffer> =>
          Buffer.from((await cdp.send('Page.captureScreenshot', { format: 'png' })).data, 'base64')
        const png = await shoot()
        if (png.length <= MAX_PREVIEW_BYTES) return { png, ...where }
        const less = { ...SIZES[size], deviceScaleFactor: SIZES[size].deviceScaleFactor / 2 }
        await cdp.send('Emulation.setDeviceMetricsOverride', less)
        return { png: await shoot(), ...where }
      }),
    close: run.close,
  }
}
