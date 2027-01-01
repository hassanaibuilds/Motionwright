import { spawn } from 'node:child_process'

/** Reads lists of programs; when the app goes away its input closes, and it ends the last list. */
const SCRIPT = `while read -r line; do last=$line; done; for p in $last; do kill -9 "$p"; done 2>/dev/null`

/**
 * A tiny program outside the lock that outlives the app. If the app crashes while a command runs, nobody else
 * would be left to end it: programs in the lock may not stop each other.
 */
export function createUndertaker() {
  const child = spawn('/bin/bash', ['-c', SCRIPT], {
    detached: true,
    env: {},
    stdio: ['pipe', 'ignore', 'ignore'],
  })
  child.on('error', () => undefined)
  child.stdin.on('error', () => undefined)
  child.unref()
  return {
    /** What to end, replacing the list before; a negative number is a whole group. */
    remember: (pids: readonly number[]): void => {
      const safe = pids.filter((pid) => Math.abs(pid) > 1) // -1 would mean every program
      child.stdin.write(`${safe.join(' ')}\n`)
    },
    /** Closes by itself when the app dies. */
    input: child.stdin,
    /** Everything ended the normal way: forget the list and go. */
    dismiss: (): void => void child.stdin.end('\n'),
  }
}

export type Undertaker = ReturnType<typeof createUndertaker>
