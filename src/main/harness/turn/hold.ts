import type { Batch } from './batch-prompt'
import type { InboxItem } from './inbox'
import { TURN_RUNNING } from './retry'
import type { TurnRunnerService } from './types'

/** A session that is busy: a turn loop, or a hold (`held` resolves when it ends). */
export type Live = {
  ctrl?: AbortController
  cancelled: boolean
  idle: (() => void)[]
  held?: Promise<void>
}

type HoldDeps = {
  live: Map<string, Live>
  take: (sessionId: string) => InboxItem[]
  start: (sessionId: string, batch: Batch) => void
}

/** `TurnRunnerService.hold`: the session counts as busy while `work` runs, so its messages wait. */
export const createHold =
  ({ live, take, start }: HoldDeps): TurnRunnerService['hold'] =>
  async (sessionId, work) => {
    if (live.has(sessionId)) throw new Error(TURN_RUNNING)
    let free = (): void => undefined
    const held = new Promise<void>((resolve) => (free = resolve))
    const state: Live = { cancelled: false, idle: [], held }
    live.set(sessionId, state)
    try {
      return await work()
    } finally {
      live.delete(sessionId)
      free()
      const waiting = take(sessionId)
      if (waiting.length > 0) start(sessionId, { items: waiting })
      const next = live.get(sessionId)
      if (next) next.idle.push(...state.idle)
      else for (const resolve of state.idle) resolve()
    }
  }
