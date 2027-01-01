import { execFile } from 'node:child_process'

export type Proc = { pid: number; memoryBytes: number }

/** Every running program of this user, from `ps`. */
export const listProcesses = (): Promise<Proc[]> =>
  new Promise((resolve, reject) => {
    const args = ['-xo', 'pid=,rss=', '-U', String(process.getuid?.() ?? 0)]
    execFile('/bin/ps', args, { maxBuffer: 4_000_000 }, (error, stdout) => {
      if (error) return reject(error)
      const rows = stdout.trim().split('\n')
      resolve(
        rows.flatMap((row) => {
          const [pid, kb] = row.trim().split(/\s+/).map(Number)
          return pid ? [{ pid, memoryBytes: (kb ?? 0) * 1024 }] : []
        }),
      )
    })
  })

/** Ends a program at once; one that is already gone is fine. */
export const killNow = (pid: number): void => {
  try {
    process.kill(pid, 'SIGKILL')
  } catch {
    // Gone already, or not ours.
  }
}

const GROUP_KILL_MS = 250
const QUIET_TRIES = 20

/**
 * Ends whole process groups. One signal is not enough for a program that keeps copying itself: a copy made
 * while the signal goes round is missed. So it repeats without a pause until the groups stay empty.
 */
export function killGroups(groups: Iterable<number>): void {
  for (const group of groups) {
    if (group <= 1) continue
    const until = Date.now() + GROUP_KILL_MS
    for (let quiet = 0; quiet < QUIET_TRIES && Date.now() < until;) {
      try {
        process.kill(-group, 'SIGKILL')
        quiet = 0
      } catch {
        quiet++ // nobody left in it, at least right now
      }
    }
  }
}
