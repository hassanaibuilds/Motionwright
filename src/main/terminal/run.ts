import { availableParallelism } from 'node:os'
import { setTimeout as sleep } from 'node:timers/promises'
import { startGuarded } from './guard'
import type { Guarded } from './guard'
import { DEFAULT_LIMITS } from './limits'
import type { Limits, StopReason } from './limits'
import { createOutputTail } from './output-tail'
import type { OutputTail } from './output-tail'
import { listProcesses } from './processes'
import { createUndertaker } from './undertaker'
import { createWatch } from './watch'

export type LockedCommand = {
  command: string
  cwd: string
  profile: string
  env: Record<string, string>
  timeoutMs: number
  signal: AbortSignal
  limits?: Partial<Limits>
}

export type LockedResult = { code: number | undefined; output: string; stopped?: StopReason }

/** Programs the user may still start while the command is at its own limit. */
const SPARE_PROCESSES = 16
const CLOSE_MS = 2_000

/** Settles with the first reason to stop that does not come from watching the programs. */
function stopSignal(
  cmd: LockedCommand,
  guarded: Guarded,
  tail: OutputTail,
  max: number,
  done: AbortSignal,
) {
  return new Promise<StopReason>((resolve) => {
    const collect = (chunk: Buffer): void => {
      if (tail.bytes() > max) return resolve('output')
      tail.add(chunk)
    }
    guarded.stdout.on('data', collect)
    guarded.stderr.on('data', collect)
    const timer = setTimeout(() => resolve('time'), cmd.timeoutMs)
    done.addEventListener('abort', () => clearTimeout(timer), { once: true })
    const cancel = (): void => resolve('cancelled')
    if (cmd.signal.aborted) cancel()
    cmd.signal.addEventListener('abort', cancel, { once: true, signal: done })
    void guarded.gone.then(() => resolve('lost'))
  })
}

/**
 * Runs one command in the lock until it ends, breaks a limit or is cancelled, then ends everything it
 * started. Never rejects for what the command did; rejects only when nothing could be started.
 */
export async function runLocked(cmd: LockedCommand): Promise<LockedResult> {
  const limits = { ...DEFAULT_LIMITS, ...cmd.limits }
  const before = await listProcesses()
  if (cmd.signal.aborted) return { code: undefined, output: '', stopped: 'cancelled' }
  const guarded = startGuarded({
    ...cmd,
    fileBytes: limits.fileBytes,
    userProcesses: before.programs.length + limits.processes + SPARE_PROCESSES,
    cpuSeconds: Math.ceil(cmd.timeoutMs / 1000) * availableParallelism(),
  })
  const tail = createOutputTail()
  const done = new AbortController()
  const undertaker = createUndertaker()
  undertaker.remember(guarded.groups().map((id) => -id))
  const watch = createWatch(guarded, before, limits, cmd.cwd, undertaker)
  const stopped = stopSignal(cmd, guarded, tail, limits.outputBytes, done.signal)
  const watching = watch.untilBroken(done.signal)
  try {
    const end = await Promise.race([
      guarded.ended.then((code) => ({ code })),
      stopped.then((reason) => ({ code: undefined, stopped: reason })),
      watching.then((reason) => ({ code: undefined, stopped: reason ?? ('lost' as const) })),
    ])
    done.abort()
    await watching // the helper takes one question at a time
    const clean = await watch.sweep()
    guarded.end()
    await Promise.race([guarded.closed, sleep(CLOSE_MS)])
    const sure = clean ? end : { code: undefined, stopped: 'lost' as const }
    return { ...sure, output: tail.text() }
  } finally {
    done.abort()
    guarded.end()
    guarded.release()
    undertaker.dismiss()
  }
}
