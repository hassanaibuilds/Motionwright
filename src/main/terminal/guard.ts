import { spawn } from 'node:child_process'
import type { Readable, Writable } from 'node:stream'
import { createInterface } from 'node:readline'
import { killGroups } from './processes'
import { guardArgs } from './guard-script'
import { GUARD_SHELL, LOCK_PROGRAM } from './profile'

const ANSWER_MS = 5_000
/** ksh reports a program ended by a signal as 256 + its number; everyone else uses 128. */
const KSH_SIGNAL = 256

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
    LOCK_PROGRAM,
    [
      '-p',
      input.profile,
      GUARD_SHELL,
      ...guardArgs(input.command, [
        Math.floor(input.fileBytes / 1024),
        input.userProcesses,
        input.cpuSeconds,
      ]),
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
    if (word === 'exit') {
      const code = numbers[0] ?? 1
      onExit(code > KSH_SIGNAL ? code - KSH_SIGNAL + 128 : code)
    }
    if (word === 'live') answer?.(numbers)
  })
  void closed.catch(() => undefined).finally(() => answer?.(undefined))

  const send = (word: 'ask' | 'end', pids: readonly number[]) =>
    new Promise<number[] | undefined>((resolve) => {
      const timer = setTimeout(() => answer?.(undefined), ANSWER_MS)
      answer = (found) => {
        clearTimeout(timer)
        answer = undefined
        resolve(found)
      }
      if (!stdin.writable) return answer(undefined)
      stdin.write(`${word} ${pids.join(' ')}\n`)
    })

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
     * Which of these programs (or groups, as negative numbers) are inside this lock; undefined when the helper
     * no longer answers, or when it can also reach the app itself: then the lock is open.
     */
    inside: async (pids: readonly number[]): Promise<number[] | undefined> => {
      const found = await send('ask', [process.pid, ...pids])
      return found?.includes(process.pid) ? undefined : found
    },
    /** Stops these from inside the lock, where nobody else's program can be hit. */
    endInside: async (pids: readonly number[]): Promise<void> => void (await send('end', pids)),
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
