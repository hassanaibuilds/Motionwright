import { statfs } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Guarded } from './guard'
import type { Limits, StopReason } from './limits'
import { killNow, listProcesses } from './processes'
import type { Proc } from './processes'

const SWEEPS = 40
/** Rounds without an answer before giving up on the helper. */
const SILENT_MAX = 2

type Found = { programs: Proc[]; groups: number[] }

/** Finds, measures and ends the programs of one guarded command. `before` = what ran before it started. */
export function createWatch(
  guarded: Guarded,
  before: readonly Proc[],
  limits: Limits,
  dir: string,
) {
  let known = new Set(before.map((p) => p.pid))
  let knownGroups = new Set(before.map((p) => p.group))
  /** Confirmed inside the lock: still ours to end if the helper falls silent. */
  let last: Found = { programs: [], groups: [] }

  const find = async (): Promise<Found | undefined> => {
    const programs = await listProcesses()
    const pids = new Set(programs.map((p) => p.pid))
    const groups = new Set(programs.map((p) => p.group))
    known = new Set([...known].filter((pid) => pids.has(pid))) // a number may be used again
    knownGroups = new Set([...knownGroups].filter((id) => groups.has(id)))
    const fresh = programs.filter((p) => !p.ended && !known.has(p.pid) && !guarded.isGuard(p.pid))
    const freshGroups = [...groups].filter((id) => !knownGroups.has(id) && id !== guarded.child.pid)
    const ask = [...fresh.map((p) => p.pid), ...freshGroups.map((id) => -id)]
    const answer = await guarded.inside(ask)
    if (!answer) return undefined
    const inside = new Set(answer)
    last = {
      programs: fresh.filter((p) => inside.has(p.pid)),
      groups: freshGroups.filter((id) => inside.has(-id)),
    }
    return last
  }

  /** The limit that is broken right now, if any. */
  const check = async (): Promise<StopReason | undefined> => {
    const found = (await find())?.programs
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
     * Ends everything the command started. The stopping is done by the helper inside the lock, where macOS
     * refuses every program that is not in it; so a wrong answer about a stranger does no harm. One empty
     * round could be luck, so two in a row count as done. False when it could not make sure.
     */
    sweep: async (): Promise<boolean> => {
      let silent = 0
      let quiet = 0
      for (let i = 0; i < SWEEPS && silent < SILENT_MAX; i++) {
        guarded.endCommand()
        const found = await find()
        if (!found) {
          silent++
          for (const { pid } of last.programs) killNow(pid)
          continue
        }
        const { programs, groups } = found
        await guarded.endInside([...groups.map((id) => -id), ...programs.map((p) => p.pid)])
        quiet = programs.length + groups.length === 0 ? quiet + 1 : 0
        if (quiet === 2) return true
      }
      return false
    },
  }
}
