import { spawn } from 'node:child_process'
import { setTimeout as sleep } from 'node:timers/promises'
import { expect, it } from 'vitest'
import { startGuarded } from './guard'
import { createLockKit } from './lock-kit'

/**
 * macOS answers "yes, you may signal it" for anyone's program that ended a moment ago, so the app can take a
 * stranger for its own. Ending strangers once stopped a whole test run; now macOS itself refuses it.
 */
it.runIf(process.platform === 'darwin').each([
  ['the lock holds', (profile: string) => profile, []],
  ['the lock is open', () => '(version 1)(allow default)', undefined],
])('ends no program outside the lock when %s', async (_, profileOf, answer) => {
  const kit = await createLockKit()
  const stranger = spawn('sleep', ['30'], { detached: true, stdio: 'ignore' })
  const pid = stranger.pid ?? 0
  const guarded = startGuarded({
    ...kit,
    profile: profileOf(kit.profile),
    cwd: kit.projectDir,
    command: 'sleep 20',
    fileBytes: 1e6,
    userProcesses: 2_000,
    cpuSeconds: 60,
  })
  expect(await guarded.inside([pid, -pid])).toEqual(answer)
  await guarded.endInside([pid, -pid])
  expect([stranger.exitCode, stranger.signalCode]).toEqual([null, null])
  guarded.child.stdin?.end() // its last round, as after a crash
  await sleep(300)
  process.kill(pid, 0)
  guarded.end()
  stranger.kill()
  await kit.remove()
})
