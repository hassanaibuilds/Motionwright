import { execFile } from 'node:child_process'
import { mkdtemp, realpath } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { promisify } from 'node:util'
import { makeReachable } from '../project/reachable'
import { buildLockProfile } from './profile'
import { lockedEnv, writeStarters } from './programs'
import type { Programs } from './programs'
import { runLocked } from './run'
import type { LockedResult } from './run'
import { findLockProblem } from './self-test'

export type { LockedResult } from './run'
export type { StopReason } from './limits'
export { DEFAULT_SECONDS, MAX_SECONDS } from './limits'

export type TerminalCommand = {
  projectDir: string
  command: string
  timeoutMs: number
  signal: AbortSignal
}

export type Terminal = {
  run: (cmd: TerminalCommand) => Promise<LockedResult>
  /** Ends every running command; for when the app quits. */
  stop: () => Promise<void>
}

/** The lock cannot be trusted on this computer right now, so nothing was run. */
export class TerminalOffError extends Error {
  constructor(readonly problem: string) {
    super(`The terminal is off: ${problem}.`)
    this.name = 'TerminalOffError'
  }
}

const LEFTOVER =
  'a program from an earlier command could not be stopped. It is still locked in; restarting the computer ends it'
/** Characters of a too long path in the answer. */
const SHOWN_PATH = 200

type Deps = {
  programs: () => Promise<Programs>
  /** Test seam. */
  buildProfile?: typeof buildLockProfile
}

/** Only macOS has a lock we trust; elsewhere the terminal does not exist (D26). */
export const terminalSupported = (platform: string): boolean => platform === 'darwin'

/** Makes a folder for one use and removes it after; `rm` steps down folder by folder, so depth is no problem. */
async function withTempFolder<T>(use: (folder: string) => Promise<T>): Promise<T> {
  const folder = await realpath(await mkdtemp(join(tmpdir(), 'motionwright-terminal-')))
  try {
    return await use(folder)
  } finally {
    await makeReachable(folder)
    await promisify(execFile)('/bin/rm', ['-rf', folder]).catch(() => undefined)
  }
}

/**
 * The locked terminal (spec 067). Commands of one project run one after another; the lock is tested with real
 * escapes before the first one, and again until it passes once.
 */
export function createTerminal({ programs, buildProfile = buildLockProfile }: Deps): Terminal {
  const last = new Map<string, Promise<unknown>>()
  const closing = new AbortController()
  /** A program got away from the clean-up: no more commands until the app starts again. */
  let leftover = false
  let proven: Promise<LockedResult | undefined> | undefined

  const runOnce = (cmd: TerminalCommand): Promise<LockedResult> =>
    withTempFolder(async (tempDir) => {
      const projectDir = await realpath(cmd.projectDir)
      const readable = await writeStarters(tempDir, await programs())
      const result = await runLocked({
        command: cmd.command,
        cwd: projectDir,
        profile: buildProfile({ projectDir, tempDir, programs: readable }),
        env: lockedEnv(tempDir),
        timeoutMs: cmd.timeoutMs,
        signal: AbortSignal.any([cmd.signal, closing.signal]),
      })
      leftover ||= result.leftover === true
      const [deep] = await makeReachable(projectDir)
      if (!deep) return result
      const where = relative(projectDir, deep).slice(0, SHOWN_PATH)
      const note = `(Too deep for the app to open or restore, remove or shorten it: ${where}...)`
      return { ...result, output: `${result.output}\n${note}` }
    })

  /** Settles with nothing when the lock holds, or with the limit that kept the test from finishing. */
  const prove = (): Promise<LockedResult | undefined> =>
    withTempFolder(async (folder) => {
      const signal = new AbortController().signal
      const run = (command: string, projectDir: string) =>
        runOnce({ command, projectDir, timeoutMs: 15_000, signal })
      const { problem, cutShort } = await findLockProblem(run, folder).catch((e: unknown) => ({
        problem: e instanceof Error ? e.message : 'it did not run',
        cutShort: undefined,
      }))
      if (problem) throw new TerminalOffError(`its lock did not pass the safety test (${problem})`)
      return cutShort
    })

  const ready = async (): Promise<LockedResult | undefined> => {
    proven ??= prove()
    const mine = proven
    const cutShort = await mine.catch((e: unknown) => {
      if (proven === mine) proven = undefined
      throw e
    })
    if (cutShort && proven === mine) proven = undefined
    return cutShort
  }

  return {
    run: (cmd) => {
      const turn = (last.get(cmd.projectDir) ?? Promise.resolve())
        .catch(() => undefined)
        .then(async () => {
          if (leftover) throw new TerminalOffError(LEFTOVER)
          const unready = await ready()
          return unready ?? runOnce(cmd)
        })
      last.set(cmd.projectDir, turn)
      const forget = (): void => {
        if (last.get(cmd.projectDir) === turn) last.delete(cmd.projectDir)
      }
      turn.then(forget, forget)
      return turn
    },
    stop: async () => {
      closing.abort()
      await Promise.allSettled(last.values())
    },
  }
}
