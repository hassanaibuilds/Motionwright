import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createLockKit, nap, runInKit, running } from './lock-kit'
import type { LockKit, RunOptions } from './lock-kit'

describe.runIf(process.platform === 'darwin')('limits of a locked command', () => {
  let kit: LockKit
  beforeAll(async () => {
    kit = await createLockKit()
  })
  afterAll(() => kit.remove())

  const run = (command: string, o: RunOptions = {}) => runInKit(kit, command, o)

  it('stops a command that uses too much memory', async () => {
    const hog = `node -e 'const a=[];setInterval(()=>a.push(Buffer.alloc(3e7,1)),20)'`
    expect(await run(hog, { limits: { memoryBytes: 3e8 } })).toMatchObject({ stopped: 'memory' })
  })

  it('stops a command that starts too many programs', async () => {
    const many = `for i in $(seq 30); do sleep ${nap(45)} & done; wait`
    expect(await run(many, { limits: { processes: 20 } })).toMatchObject({ stopped: 'processes' })
    expect(running(nap(45))).toBe(0)
  })

  it('ends a program that keeps copying itself, every time', async () => {
    for (let i = 0; i < 2; i++) {
      await run(`f() { f | f & }; f; sleep ${nap(46)}`, {
        limits: { processes: 10 },
        timeoutMs: 700,
      })
      expect(running(nap(46)) + running('f | f &')).toBe(0)
    }
  })

  it('stops endless output and too large files', async () => {
    expect(await run('yes', { limits: { outputBytes: 1e6 } })).toMatchObject({ stopped: 'output' })
    const big = await run(
      'head -c 5000000 /dev/zero > big; ls -l big | tr -s " " | cut -d" " -f5',
      {
        limits: { fileBytes: 1_024_000 },
      },
    )
    expect(big.output).toMatch(/1024000$/)
  })

  it('stops when the disk is nearly full', async () => {
    const r = await run('sleep 5', { limits: { freeDiskBytes: Number.MAX_SAFE_INTEGER } })
    expect(r.stopped).toBe('disk')
  })
})
