import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { TerminalOffError, createTerminal, terminalSupported } from '.'
import { createLockKit } from './lock-kit'
import type { LockKit } from './lock-kit'
import { buildLockProfile } from './profile'
import * as runner from './run'

/** Starts a program a moment later, so it is new to a command that runs already. */
const spawnSoon = async (file: string, args: string[]) => {
  await sleep(60)
  return spawn(file, args, { stdio: 'ignore' })
}

it('exists on macOS only', () => {
  expect(['darwin', 'win32', 'linux'].map(terminalSupported)).toEqual([true, false, false])
})

describe.runIf(process.platform === 'darwin')('the locked terminal', () => {
  let kit: LockKit
  beforeAll(async () => {
    kit = await createLockKit()
    vi.stubEnv('TMPDIR', kit.root)
  })
  afterAll(async () => {
    vi.unstubAllEnvs()
    await kit.remove()
  })
  const programs = async () => ({ node: process.execPath })
  const cmd = (command: string) => ({
    projectDir: kit.projectDir,
    command,
    timeoutMs: 20_000,
    signal: new AbortController().signal,
  })
  const leftFolders = async () =>
    (await readdir(tmpdir())).filter((n) => n.startsWith('motionwright-terminal-'))

  it('runs commands one after another and removes its temp folder', async () => {
    const before = await leftFolders()
    const terminal = createTerminal({ programs })
    const results = await Promise.all([
      terminal.run(cmd('echo a >> order; sleep 0.3; echo b >> order; touch "$HOME/x"')),
      terminal.run(cmd('echo c >> order; cat order; ls "$HOME"')),
    ])
    expect(results[1]).toEqual({ code: 0, output: 'a\nb\nc\nbin' })
    expect(await leftFolders()).toEqual(before)
  })

  it('stays off after a program got away from the clean-up', async () => {
    const run = vi.spyOn(runner, 'runLocked')
    const terminal = createTerminal({ programs })
    await terminal.run(cmd('true'))
    run.mockResolvedValueOnce({ code: undefined, output: '', stopped: 'lost', leftover: true })
    expect(await terminal.run(cmd('true'))).toMatchObject({ stopped: 'lost' })
    await expect(terminal.run(cmd('true'))).rejects.toThrow(/still locked in/)
    run.mockRestore()
  })

  it.each([
    ['everything is allowed', () => '(version 1)(allow default)'],
    [
      'only the network is open',
      (p: Parameters<typeof buildLockProfile>[0]) => `${buildLockProfile(p)}(allow network*)`,
    ],
    [
      'only reading is open',
      (p: Parameters<typeof buildLockProfile>[0]) => `${buildLockProfile(p)}(allow file-read*)`,
    ],
    ['the lock does not start', () => 'not a profile'],
  ])('runs nothing when %s', async (_, buildProfile) => {
    const terminal = createTerminal({ programs, buildProfile })
    const bystander = spawnSoon('sleep', ['50.5'])
    await expect(terminal.run(cmd('echo x > ran'))).rejects.toThrow(TerminalOffError)
    expect((await bystander).kill(0)).toBe(true) // an open lock never costs other programs
    ;(await bystander).kill()
    expect(existsSync(join(kit.projectDir, 'ran'))).toBe(false)
  })
})
