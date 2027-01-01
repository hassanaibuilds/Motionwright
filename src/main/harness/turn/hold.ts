import type { Batch } from './batch-prompt'
import type { InboxItem } from './inbox'
import { TURN_RUNNING } from './retry'
import type { Live } from './runner'
import type { TurnRunnerService } from './types'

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
    const state: Live = { cancelled: false, idle: [] }
    live.set(sessionId, state)
    try {
      return await work()
    } finally {
      live.delete(sessionId)
      const waiting = take(sessionId)
      if (waiting.length > 0) start(sessionId, { items: waiting })
      const next = live.get(sessionId)
      if (next) next.idle.push(...state.idle)
      else for (const resolve of state.idle) resolve()
    }
  }
