import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { startGuarded } from './guard'
import { createLockKit, runInKit, nap, running } from './lock-kit'
import type { LockKit, RunOptions } from './lock-kit'
import { listProcesses } from './processes'
import * as processes from './processes'

describe.runIf(process.platform === 'darwin')('running a command in the lock', () => {
  let kit: LockKit
  beforeAll(async () => {
    kit = await createLockKit()
  })
  afterAll(() => kit.remove())

  const run = (command: string, o: RunOptions = {}) => runInKit(kit, command, o)

  it('gives the exit code and both outputs', async () => {
    expect(await run('echo out; echo err >&2; exit 3')).toEqual({ code: 3, output: 'out\nerr' })
    expect(await run('cat; echo "$0 $#"')).toEqual({ code: 0, output: '/bin/bash 0' })
  })

  it('does not give the command the channel of its guard', async () => {
    expect((await run('echo "exit 0" >&3; echo "exit 0" >&5; exit 4')).code).toBe(4)
  })

  it('stops a command that takes too long', async () => {
    const r = await run(`echo begun; sleep ${nap(41)}`, { timeoutMs: 700 })
    expect(r).toEqual({ code: undefined, stopped: 'time', output: 'begun' })
    expect(running(`sleep ${nap(41)}`)).toBe(0)
  })

  it('stops the command when the turn is stopped', async () => {
    const stop = new AbortController()
    setTimeout(() => stop.abort(), 300)
    expect(await run(`sleep ${nap(42)}`, { signal: stop.signal })).toMatchObject({
      stopped: 'cancelled',
    })
    expect(running(`sleep ${nap(42)}`)).toBe(0)
    expect(await run('echo no', { signal: stop.signal })).toMatchObject({ output: '' })
  })

  it('ends programs left behind, also detached ones with an empty environment', async () => {
    const detach = `node -e 'require("child_process").spawn("sleep",["${nap(43)}"],{detached:true,stdio:"ignore",env:{}}).unref()'`
    const r = await run(`sleep ${nap(44)} & ${detach}; sleep 0.2; echo done`)
    expect(r).toEqual({ code: 0, output: 'done' })
    expect(running(`sleep ${nap(43)}`) + running(`sleep ${nap(44)}`)).toBe(0)
  })

  it('is ended by its helper when the app goes away, also what detached itself', async () => {
    const detach = `node -e 'require("child_process").spawn("sleep",["${nap(51)}"],{detached:true,stdio:"ignore"}).unref()'`
    const guarded = startGuarded({
      ...kit,
      cwd: kit.projectDir,
      command: `${detach}\nsleep ${nap(51)}`,
      fileBytes: 1e6,
      userProcesses: 2_000,
      cpuSeconds: 60,
    })
    while (running(`sleep ${nap(51)}`) < 2) await sleep(50)
    const now = (await listProcesses()).map((p) => p.pid)
    await guarded.inside(now.filter((pid) => !guarded.isGuard(pid))) // as the app does all the time
    guarded.child.stdin?.end() // what a crash does
    await guarded.closed
    expect(running(nap(51))).toBe(0)
  })

  it('is not sure when the clean-up itself fails', async () => {
    const list = vi.spyOn(processes, 'listProcesses')
    const stop = new AbortController()
    const going = run('sleep 5', { signal: stop.signal, limits: { checkEveryMs: 100 } })
    await vi.waitFor(() => expect(list).toHaveBeenCalledOnce())
    await list.mock.results[0]?.value
    list.mockRejectedValue(new Error('ps failed'))
    stop.abort()
    expect(await going).toMatchObject({ stopped: 'lost', leftover: true })
    list.mockRestore()
  })

  it('leaves every other program alone', async () => {
    const other = spawn('sleep', [nap(48)], { detached: true, stdio: 'ignore' })
    await run('sleep 0.3')
    expect(running(nap(48))).toBe(1)
    other.kill()
  })
})
