import { openVisit } from './visit'
import type { LookAt, Visit, VisitDeps } from './visit'

/** A page nobody looked at for this long is closed. */
const IDLE_MS = 60_000

/**
 * The app's research browser: one page at a time, for the whole app. Opening another page, a stopped or finished
 * turn, a minute without use and quitting close it.
 */
export function createResearchBrowser(d: VisitDeps, idleMs = IDLE_MS) {
  let open: { owner: string; visit: Visit; off: () => void } | undefined
  let timer: NodeJS.Timeout | undefined
  let last: Promise<unknown> = Promise.resolve()
  let closing: Promise<void> = Promise.resolve()
  const quit = new AbortController()

  const inTurn = <T>(work: () => Promise<T>): Promise<T> => {
    const next = last.then(work, work)
    last = next.catch(() => undefined)
    return next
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
        open = { owner, visit, off: () => signal.removeEventListener('abort', end) }
        if (signal.aborted) await shut()
        else wait(visit)
        return visit.page
      }),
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
