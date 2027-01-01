import { statfs } from 'node:fs/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import type { Guarded } from './guard'
import type { Limits, StopReason } from './limits'
import { killGroups, killNow, listProcesses } from './processes'
import type { Proc, Running } from './processes'
import type { Undertaker } from './undertaker'

const SWEEPS = 60
/** Rounds without an answer before giving up on the helper. */
const SILENT_MAX = 2
/** A program that keeps replacing itself is gone before we can ask; its next numbers are asked about too. */
const AHEAD = 200
const LAST_NUMBER = 99_998

type Found = { programs: Proc[]; groups: number[]; others: number[] }

/** Finds, measures and ends the programs of one guarded command. `before` = what ran before it started. */
export function createWatch(
  guarded: Guarded,
  before: Running,
  limits: Limits,
  dir: string,
  undertaker: Pick<Undertaker, 'remember'>,
) {
  let known = new Set(before.programs.map((p) => p.pid))
  let knownGroups = new Set(before.programs.map((p) => p.group))
  /** Confirmed inside the lock: still ours to end if the helper falls silent. */
  let last: Found = { programs: [], groups: [], others: [] }

  const find = async (ahead = 0): Promise<Found | undefined> => {
    const { programs, newest } = await listProcesses()
    const pids = new Set(programs.map((p) => p.pid))
    const groups = new Set(programs.map((p) => p.group))
    known = new Set([...known].filter((pid) => pids.has(pid))) // a number may be used again
    knownGroups = new Set([...knownGroups].filter((id) => groups.has(id)))
    const fresh = programs.filter((p) => !p.ended && !known.has(p.pid) && !guarded.isGuard(p.pid))
    const freshGroups = [...groups].filter((id) => !knownGroups.has(id) && id !== guarded.child.pid)
    const next = Array.from({ length: ahead }, (_, i) => ((newest + i) % LAST_NUMBER) + 1)
    const others = next.filter((pid) => !pids.has(pid) && !guarded.isGuard(pid))
    const ask = [...fresh.map((p) => p.pid), ...freshGroups.map((id) => -id), ...others]
    const answer = await guarded.inside(ask)
    if (!answer) return undefined
    const inside = new Set(answer)
    last = {
      programs: fresh.filter((p) => inside.has(p.pid)),
      groups: freshGroups.filter((id) => inside.has(-id)),
      others: others.filter((pid) => inside.has(pid)),
    }
    const ours = [...guarded.groups(), ...last.groups].map((id) => -id)
    undertaker.remember([...ours, ...last.programs.map((p) => p.pid)])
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
     * Ends everything the command started: its own group, every group it made, then single programs. Only the
     * lock itself says what is ours. One empty round could be luck, so two in a row count as done. False when
     * it could not make sure.
     *
     * macOS answers "yes" for anyone's program that ended a moment ago, but not for a group whose living
     * members are strangers. So a group is ended only when the group itself was confirmed.
     */
    sweep: async (): Promise<boolean> => {
      let silent = 0
      let quiet = 0
      for (let i = 0; i < SWEEPS && silent < SILENT_MAX; i++) {
        guarded.endCommand()
        const found = await find(AHEAD)
        const { programs, groups, others } = found ?? last
        killGroups(groups)
        for (const pid of [...programs.map((p) => p.pid), ...others]) killNow(pid)
        if (!found) silent++
        quiet = found && programs.length + groups.length + others.length === 0 ? quiet + 1 : 0
        if (quiet === 2) return true
      }
      return false
    },
  }
}
