import { statfs } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Guarded } from './guard'
import type { Limits, StopReason } from './limits'
import { killNow, listProcesses } from './processes'
import type { Proc } from './processes'
import type { Undertaker } from './undertaker'

const SWEEPS = 40
/** Rounds without an answer before giving up on the helper. */
const SILENT_MAX = 2

/** Finds, measures and ends the programs of one guarded command. `before` = what ran before it started. */
export function createWatch(
  guarded: Guarded,
  before: readonly Proc[],
  limits: Limits,
  dir: string,
  undertaker: Pick<Undertaker, 'remember'>,
) {
  let known = new Set(before.map((p) => p.pid))
  /** Programs confirmed inside the lock: still ours to end if the helper is killed. */
  let members: Proc[] = []

  const find = async (): Promise<Proc[] | undefined> => {
    const now = await listProcesses()
    const running = new Set(now.map((p) => p.pid))
    known = new Set([...known].filter((pid) => running.has(pid))) // a number may be used again
    const fresh = now.filter((p) => !known.has(p.pid) && !guarded.isGuard(p.pid))
    const inside = await guarded.inside(fresh.map((p) => p.pid))
    if (!inside) return undefined
    members = fresh.filter((p) => inside.includes(p.pid))
    undertaker.remember([...guarded.groups().map((id) => -id), ...members.map((p) => p.pid)])
    return members
  }

  /** The limit that is broken right now, if any. */
  const check = async (): Promise<StopReason | undefined> => {
    const found = await find()
    if (!found) return 'lost'
    if (found.length > limits.processes) return 'processes'
    if (found.reduce((sum, p) => sum + p.memoryBytes, 0) > limits.memoryBytes) return 'memory'
    const disk = await statfs(dir)
    return disk.bavail * disk.bsize < limits.freeDiskBytes ? 'disk' : undefined
  }

  return {
    /** Checks again and again; settles with the first broken limit, or undefined once `done` aborts. */
    untilBroken: async (done: AbortSignal): Promise<StopReason | undefined> => {
      while (!done.aborted) {
        await sleep(limits.checkEveryMs, undefined, { signal: done }).catch(() => undefined)
        if (done.aborted) return undefined
        const broken = await check().catch(() => 'lost' as const)
        if (broken) return broken
      }
      return undefined
    },
    /**
     * Ends everything the command started: its group in one go, which a program that keeps copying itself
     * cannot outrun, then the programs that left the group. False when it could not make sure.
     */
    sweep: async (): Promise<boolean> => {
      let silent = 0
      for (let i = 0; i < SWEEPS && silent < SILENT_MAX; i++) {
        guarded.endCommand()
        const found = await find()
        // One by one: macOS also answers "yes" for a program of anyone that ended a moment ago. Ending it
        // again does nothing, but ending its group would hit programs that are not ours.
        for (const p of found ?? members) killNow(p.pid)
        if (found?.length === 0) return true
        if (!found) silent++
        await sleep(15)
      }
      return false
    },
  }
}
