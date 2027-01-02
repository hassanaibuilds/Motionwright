import { openVisit, VisitError } from './visit'
import type { LookAt, Visit, VisitDeps } from './visit'

/** A page nobody looked at for this long is closed. */
const IDLE_MS = 60_000
/** No page stays open longer than this, used or not: its scripts run all the time. */
const LIFE_MS = 240_000

/**
 * The app's research browser: one page at a time, for the whole app, so opening one in another chat closes it here
 * (the agent is told to open it again). Opening another page, a stopped or finished
 * turn, a minute without use and quitting close it.
 */
export function createResearchBrowser(d: VisitDeps, idleMs = IDLE_MS) {
  let open: { owner: string; visit: Visit; off: () => void } | undefined
  let timer: NodeJS.Timeout | undefined
  let last: Promise<unknown> = Promise.resolve()
  let closing: Promise<void> = Promise.resolve()
  const quit = new AbortController()

  /** One after the other. Who is stopped while waiting does not wait on. */
  const inTurn = <T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> => {
    const go = (): Promise<T> => {
      signal?.throwIfAborted()
      return work()
    }
    const next = last.then(go, go)
    last = next.catch(() => undefined)
    if (!signal) return next
    return new Promise((ok, no) => {
      const stop = (): void => no(new VisitError('Cancelled'))
      if (signal.aborted) stop()
      signal.addEventListener('abort', stop, { once: true })
      next.then(ok, no).finally(() => signal.removeEventListener('abort', stop))
    })
  }
  const shut = async (only?: Visit): Promise<void> => {
    const now = open
    if (!now || (only && now.visit !== only)) return closing
    open = undefined
    clearTimeout(timer)
    now.off()
    closing = now.visit.close()
    await closing
  }
  const wait = (visit: Visit): void => {
    clearTimeout(timer)
    timer = setTimeout(() => void shut(visit), idleMs)
    timer.unref()
  }

  return {
    open: (owner: string, chrome: string, url: string, turn: AbortSignal) =>
      inTurn(async () => {
        await shut()
        const signal = AbortSignal.any([turn, quit.signal])
        const visit = await openVisit(chrome, url, d, signal)
        const end = (): void => void shut(visit)
        signal.addEventListener('abort', end, { once: true })
        const life = setTimeout(end, LIFE_MS)
        life.unref()
        const off = (): void => {
          clearTimeout(life)
          signal.removeEventListener('abort', end)
        }
        open = { owner, visit, off }
        if (signal.aborted) await shut()
        else wait(visit)
        return visit.page
      }, turn),
    /** Undefined when this chat has no page open any more. */
    look: (owner: string, at: LookAt) =>
      inTurn(async () => {
        const now = open
        if (now?.owner !== owner) return undefined
        clearTimeout(timer)
        try {
          const seen = await now.visit.look(at)
          wait(now.visit)
          return seen
        } catch (e) {
          await shut(now.visit)
          throw e
        }
      }),
    stop: async (): Promise<void> => {
      quit.abort()
      await last
      await shut()
    },
  }
}
export type ResearchBrowser = ReturnType<typeof createResearchBrowser>
