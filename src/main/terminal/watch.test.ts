import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { expect, it } from 'vitest'
import type { Guarded } from './guard'
import { DEFAULT_LIMITS } from './limits'
import { listProcesses } from './processes'
import { createWatch } from './watch'

/**
 * macOS answers "yes, you may signal it" for any program that ended a moment ago, so the helper can name a
 * stranger. Ending that stranger's group once stopped a whole test run.
 */
it.runIf(process.platform === 'darwin')('never ends the group of a program it finds', async () => {
  const before = await listProcesses()
  const parent = spawn('/bin/bash', ['-c', 'sleep 30 & echo $!; wait; sleep 30'], {
    detached: true,
  })
  const [line] = (await once(parent.stdout, 'data')) as [Buffer]
  const child = Number(line.toString())
  const guarded: Pick<Guarded, 'child' | 'inside' | 'isGuard' | 'endCommand' | 'groups'> = {
    child: spawn('true'),
    groups: () => [],
    inside: async (pids) => pids.filter((p) => p === child),
    isGuard: () => false,
    endCommand: () => undefined,
  }
  await createWatch(guarded as Guarded, before, DEFAULT_LIMITS, '/', {
    remember: () => undefined,
  }).sweep()
  expect((await listProcesses()).programs.some((p) => p.pid === child)).toBe(false)
  expect([parent.exitCode, parent.signalCode]).toEqual([null, null])
  process.kill(-(parent.pid ?? 0), 'SIGKILL')
})
