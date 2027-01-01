import { execFile } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildLockProfile } from './profile'
import { lockedEnv, writeStarters } from './programs'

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
  const run = (command: string) =>
    new Promise<{ code: number; out: string }>((resolve) => {
      execFile(
        '/usr/bin/sandbox-exec',
        ['-p', profile, '/bin/bash', '-c', command],
        { cwd: projectDir, env: lockedEnv(tempDir), timeout: 20_000 },
        (e, stdout, stderr) =>
          resolve({ code: e ? Number(e.code ?? 1) : 0, out: `${stdout}${stderr}` }),
      )
    })
  return { root, chat, projectDir, tempDir, run, remove: () => rm(root, { recursive: true }) }
}

export type LockKit = Awaited<ReturnType<typeof createLockKit>>
