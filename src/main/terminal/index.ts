import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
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

export type Terminal = { run: (cmd: TerminalCommand) => Promise<LockedResult> }

/** The lock does not hold on this computer, so nothing was run. */
export class TerminalOffError extends Error {
  constructor(readonly problem: string) {
    super(`The terminal is off: its lock did not pass the safety test (${problem}).`)
    this.name = 'TerminalOffError'
  }
}

type Deps = {
  programs: () => Promise<Programs>
  /** Test seam. */
  buildProfile?: typeof buildLockProfile
}

/** Only macOS has a lock we trust; elsewhere the terminal does not exist (D26). */
export const terminalSupported = (platform: string): boolean => platform === 'darwin'

/** Makes a folder for one use and removes it after. */
async function withTempFolder<T>(use: (folder: string) => Promise<T>): Promise<T> {
  const folder = await realpath(await mkdtemp(join(tmpdir(), 'motionwright-terminal-')))
  try {
    return await use(folder)
  } finally {
    await rm(folder, { recursive: true, force: true, maxRetries: 2 }).catch(() => undefined)
  }
}

/**
 * The locked terminal (spec 067). Commands of one project run one after another; the lock is tested with real
 * escapes before the first one, and again until it passes once.
 */
export function createTerminal({ programs, buildProfile = buildLockProfile }: Deps): Terminal {
  const last = new Map<string, Promise<unknown>>()
  let proven: Promise<void> | undefined

  const runOnce = (cmd: TerminalCommand): Promise<LockedResult> =>
    withTempFolder(async (tempDir) => {
      const projectDir = await realpath(cmd.projectDir)
      const readable = await writeStarters(tempDir, await programs())
      return runLocked({
        command: cmd.command,
        cwd: projectDir,
        profile: buildProfile({ projectDir, tempDir, programs: readable }),
        env: lockedEnv(tempDir),
        timeoutMs: cmd.timeoutMs,
        signal: cmd.signal,
      })
    })

  const prove = (): Promise<void> =>
    withTempFolder(async (folder) => {
      const signal = new AbortController().signal
      const problem = await findLockProblem(
        (command, projectDir) => runOnce({ command, projectDir, timeoutMs: 15_000, signal }),
        folder,
      ).catch((e: unknown) => (e instanceof Error ? e.message : 'it did not run'))
      if (problem) throw new TerminalOffError(problem)
    })

  const ready = (): Promise<void> => {
    proven ??= prove().catch((e: unknown) => {
      proven = undefined
      throw e
    })
    return proven
  }

  return {
    run: (cmd) => {
      const turn = (last.get(cmd.projectDir) ?? Promise.resolve())
        .catch(() => undefined)
        .then(async () => {
          await ready()
          return runOnce(cmd)
        })
      last.set(cmd.projectDir, turn)
      const forget = (): void => {
        if (last.get(cmd.projectDir) === turn) last.delete(cmd.projectDir)
      }
      turn.then(forget, forget)
      return turn
    },
  }
}
