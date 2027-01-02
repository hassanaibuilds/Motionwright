import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Browser, LaunchOptions } from 'puppeteer-core'
import { openGateway } from './gateway'
import type { Gateway, GatewayDeps } from './gateway'

export const PROFILES = join(tmpdir(), 'motionwright-browser')
const START_MS = 15_000
const CLOSE_MS = 2000

/**
 * How the research browser runs (spec 071). Its only way out is the gateway, also for addresses of this computer;
 * QUIC, WebRTC and its own name look-ups are off. Chrome's sandbox stays on. It is driven over a pipe, so it ends
 * when the app ends, also after a crash.
 */
export const launchOptions = (o: {
  chrome: string
  profile: string
  gateway: string
}): LaunchOptions => ({
  executablePath: o.chrome,
  userDataDir: o.profile,
  ...{ headless: 'shell', pipe: true, timeout: START_MS, acceptInsecureCerts: false },
  ...{ handleSIGINT: false, handleSIGTERM: false, handleSIGHUP: false },
  downloadBehavior: { policy: 'deny' },
  defaultViewport: { width: 1280, height: 800 },
  args: [
    `--proxy-server=${o.gateway}`,
    '--proxy-bypass-list=<-loopback>',
    '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    '--disable-quic',
    '--force-webrtc-ip-handling-policy=disable_non_proxied_udp',
    '--block-new-web-contents',
    '--mute-audio',
    '--hide-scrollbars',
    '--js-flags=--max-old-space-size=512',
  ],
})

const isAlive = (pid: number): boolean => {
  try {
    process.kill(pid, 0)
    return true
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM'
  }
}

/** Removes profiles of an app that is no longer running. Their names start with its process id. */
export async function sweepProfiles(root = PROFILES): Promise<void> {
  for (const name of await readdir(root).catch(() => [])) {
    const pid = Number(/^(\d+)-/.exec(name)?.[1])
    if (pid && !isAlive(pid)) await remove(join(root, name))
  }
}
const remove = (dir: string): Promise<void> =>
  rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).catch(() => undefined)

export type Running = { browser: Browser; gateway: Gateway; close: () => Promise<void> }

/** Chrome ends by itself when asked; a frozen one is ended. */
async function end(browser: Browser): Promise<void> {
  const child = browser.process()
  const gone = new Promise<void>((ok) => {
    if (!child || child.exitCode !== null || child.signalCode !== null) ok()
    else child.once('exit', () => ok())
  })
  const kill = setTimeout(() => child?.kill('SIGKILL'), CLOSE_MS)
  browser.close().catch(() => child?.kill('SIGKILL'))
  await gone
  clearTimeout(kill)
}

/** A new browser with an empty profile and its own gateway. `close` leaves nothing behind. */
export async function launch(chrome: string, deps: GatewayDeps): Promise<Running> {
  await sweepProfiles()
  await mkdir(PROFILES, { recursive: true })
  const profile = await mkdtemp(join(PROFILES, `${String(process.pid)}-`))
  const gateway = await openGateway(deps)
  const clean = async (): Promise<void> => {
    await gateway.close()
    await remove(profile)
  }
  try {
    const { launch: start } = await import('puppeteer-core')
    const browser = await start(launchOptions({ chrome, profile, gateway: gateway.address }))
    let closing: Promise<void> | undefined
    return { browser, gateway, close: () => (closing ??= end(browser).then(clean)) }
  } catch (e) {
    await clean()
    throw e
  }
}
