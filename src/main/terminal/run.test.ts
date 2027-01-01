import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createUndertaker } from './undertaker'
import { createLockKit, runInKit, nap, running } from './lock-kit'
import type { LockKit, RunOptions } from './lock-kit'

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

  it('is ended by the undertaker when the app crashes', async () => {
    const program = spawn('sleep', [nap(51)], { detached: true, stdio: 'ignore' })
    const undertaker = createUndertaker()
    undertaker.remember([1_000_000])
    undertaker.remember([-(program.pid ?? 0)])
    undertaker.input.end() // what a crash does
    await once(program, 'exit')
    expect(program.signalCode).toBe('SIGKILL')
  })

  it('is left alone by the undertaker after a normal end', async () => {
    const program = spawn('sleep', [nap(52)], { detached: true, stdio: 'ignore' })
    const undertaker = createUndertaker()
    undertaker.remember([-(program.pid ?? 0)])
    undertaker.dismiss()
    await sleep(400)
    expect(program.signalCode).toBeNull()
    program.kill()
  })

  it('leaves every other program alone', async () => {
    const other = spawn('sleep', [nap(48)], { detached: true, stdio: 'ignore' })
    await run('sleep 0.3')
    expect(running(nap(48))).toBe(1)
    other.kill()
  })
})
