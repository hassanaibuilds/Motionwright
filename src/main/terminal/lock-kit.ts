import { execFile, execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Limits } from './limits'
import { buildLockProfile } from './profile'
import { lockedEnv, writeStarters } from './programs'
import { runLocked } from './run'

/** Test kit: a chat folder with secrets around the project, and a plain way to run a command in the lock. */
export async function createLockKit() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'mw-lock-')))
  const chat = join(root, 'sessions', 'one')
  const projectDir = join(chat, 'work')
  const tempDir = join(root, 'run-temp')
  await mkdir(join(projectDir, 'renders'), { recursive: true })
  await mkdir(join(root, 'sessions', 'two'), { recursive: true })
  await mkdir(tempDir)
  await writeFile(join(chat, 'session.json'), 'chat-secret')
  await writeFile(join(root, 'sessions', 'two', 'session.json'), 'chat-secret')
  await writeFile(join(projectDir, 'DIRECTION.md'), 'calm and slow\n')
  const programs = await writeStarters(tempDir, { node: process.execPath })
  const profile = buildLockProfile({ projectDir, tempDir, programs })
  const env = lockedEnv(tempDir)
  const run = (command: string) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        '/usr/bin/sandbox-exec',
        ['-p', profile, '/bin/bash', '-c', command],
        { cwd: projectDir, env, timeout: 20_000 },
        (e, stdout, stderr) =>
          resolve({ code: e ? Number(e.code ?? 1) : 0, out: `${stdout}${stderr}` }),
      )
    })
  const remove = () => rm(root, { recursive: true })
  return { root, chat, projectDir, tempDir, profile, env, run, remove }
}

export type LockKit = Awaited<ReturnType<typeof createLockKit>>

export type RunOptions = { timeoutMs?: number; signal?: AbortSignal; limits?: Partial<Limits> }

/** Runs a command the way the terminal does, with quick checks. */
export const runInKit = (kit: LockKit, command: string, o: RunOptions = {}) =>
  runLocked({
    command,
    cwd: kit.projectDir,
    profile: kit.profile,
    env: kit.env,
    timeoutMs: o.timeoutMs ?? 20_000,
    signal: o.signal ?? new AbortController().signal,
    limits: { checkEveryMs: 100, ...o.limits },
  })

/** How many programs on this computer have `text` in their command line, guards left out. */
export const running = (text: string): number =>
  execFileSync('/bin/ps', ['-axo', 'args='], { encoding: 'utf8' })
    .split('\n')
    .filter((l) => l.includes(text) && !l.includes('guard')).length

/** A long sleep time no other test run uses, to find the program by. */
export const nap = (seconds: number): string => `${seconds}.${process.pid}`
