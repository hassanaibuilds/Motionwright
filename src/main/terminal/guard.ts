import { spawn } from 'node:child_process'
import type { Readable, Writable } from 'node:stream'
import { createInterface } from 'node:readline'
import { killGroups } from './processes'

/**
 * Runs inside the lock around the command. Only a program in the same lock may signal another one in it, so a
 * small helper there can tell the app which programs belong to this command, also ones that detached
 * themselves. The lock lets everyone ask that (signal 0), but a command can really signal only its own
 * children, so it cannot stop the helper. The answer comes on channel 3, which the command does not get.
 * $1 = command, $2 = largest file in KB, $3 = most programs for this user,
 * $4 = most processor seconds for one program. The command leads its own group (`set -m`).
 */
const GUARD = `
exec 5<&0 </dev/null
set -m
( ulimit -c 0; ulimit -f "$2"; ulimit -u "$3"; ulimit -t "$4"; exec /bin/bash -c "$1" ) 3>&- 5<&- &
command=$!
set +m
echo "command $command" >&3
( while read -r pids; do
    live=; for p in $pids; do kill -0 "$p" 2>/dev/null && live="$live $p"; done
    echo "live$live" >&3
  done ) <&5 &
echo "helper $!" >&3
wait "$command" 2>/dev/null
echo "exit $?" >&3
wait
`

const ANSWER_MS = 5_000

export type GuardInput = {
  profile: string
  command: string
  cwd: string
  env: Record<string, string>
  fileBytes: number
  userProcesses: number
  cpuSeconds: number
}

/** Starts a command in the lock, with its helper. */
export function startGuarded(input: GuardInput) {
  const child = spawn(
    '/usr/bin/sandbox-exec',
    [
      '-p',
      input.profile,
      '/bin/bash',
      '-c',
      GUARD,
      'guard',
      input.command,
      String(Math.floor(input.fileBytes / 1024)),
      String(input.userProcesses),
      String(input.cpuSeconds),
    ],
    { cwd: input.cwd, env: input.env, detached: true, stdio: ['pipe', 'pipe', 'pipe', 'pipe'] },
  )
  const [stdin, stdout, stderr, channel] = child.stdio as unknown as [
    Writable,
    Readable,
    Readable,
    Readable,
  ]
  let helper: number | undefined
  let group: number | undefined
  let answer: ((pids: number[] | undefined) => void) | undefined
  stdin.on('error', () => answer?.(undefined)) // the helper is gone
  let onExit: (code: number) => void = () => undefined
  const ended = new Promise<number>((resolve) => (onExit = resolve))
  const closed = new Promise<void>((resolve, reject) => {
    child.once('error', reject)
    child.once('close', () => resolve())
  })
  const gone = new Promise<void>((resolve) => {
    child.once('exit', () => resolve())
    child.once('error', () => resolve()) // it never started
  })
  createInterface({ input: channel }).on('line', (line) => {
    const [word, ...rest] = line.split(' ')
    const numbers = rest.filter(Boolean).map(Number)
    if (word === 'helper') helper = numbers[0]
    if (word === 'command') group = numbers[0]
    if (word === 'exit') onExit(numbers[0] ?? 1)
    if (word === 'live') answer?.(numbers)
  })
  void closed.catch(() => undefined).finally(() => answer?.(undefined))

  return {
    child,
    stdout,
    stderr,
    /** The exit code of the command itself; never settles when the guard is killed. */
    ended,
    /** The guard itself ended. While a command runs that should never happen. */
    gone,
    /** All output is in and the guard is gone. */
    closed,
    isGuard: (pid: number): boolean => pid === child.pid || pid === helper,
    /**
     * Which of these programs (or groups, as negative numbers) are inside this lock; undefined when the helper no longer answers, or when it
     * can also reach the app itself: then the lock is open and its answer would name other people's programs.
     */
    inside: (pids: readonly number[]): Promise<number[] | undefined> =>
      new Promise((resolve) => {
        const timer = setTimeout(() => answer?.(undefined), ANSWER_MS)
        answer = (found) => {
          clearTimeout(timer)
          answer = undefined
          resolve(found?.includes(process.pid) ? undefined : found)
        }
        if (!stdin.writable) return answer(undefined)
        stdin.write(`${[process.pid, ...pids].join(' ')}\n`)
      }),
    /** Ends the command's own group; it leaves the guard alive to answer. */
    endCommand: (): void => killGroups(group === undefined ? [] : [group]),
    /** The guard's group and the command's. */
    groups: (): number[] => [child.pid, group].filter((id) => id !== undefined),
    /** Ends the command's group and the guard's, and lets go of their output. */
    end: (): void => {
      killGroups([group, child.pid].filter((id) => id !== undefined))
    },
    release: (): void => {
      for (const stream of child.stdio) stream?.destroy()
    },
  }
}

export type Guarded = ReturnType<typeof startGuarded>
