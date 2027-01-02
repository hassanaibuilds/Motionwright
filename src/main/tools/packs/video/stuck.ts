import type { CreativeHost, ProcessResult } from '../../../verify/host'

/** A render that says nothing new for this long is stuck (spec 069). */
export const STUCK_MS = 180_000
export const STUCK =
  'The render made no progress for 3 minutes, so it was stopped. Look for an endless loop, a huge picture or a file that never loads, then render again.'

/** Runs a render and stops it when its output stops changing. A cancel stays a cancel. */
export async function runWatched(
  host: CreativeHost,
  cmd: Parameters<CreativeHost['run']>[0],
  opts: { signal: AbortSignal; onLine: (line: string) => void },
): Promise<ProcessResult> {
  const stop = new AbortController()
  const arm = (): ReturnType<typeof setTimeout> => setTimeout(() => stop.abort(), STUCK_MS)
  let timer = arm()
  let last = ''
  const onLine = (line: string): void => {
    if (line !== last) {
      clearTimeout(timer)
      timer = arm()
    }
    last = line
    opts.onLine(line)
  }
  try {
    return await host.run(cmd, { signal: AbortSignal.any([opts.signal, stop.signal]), onLine })
  } catch (e) {
    if (stop.signal.aborted && !opts.signal.aborted) throw new Error(STUCK, { cause: e })
    throw e
  } finally {
    clearTimeout(timer)
  }
}
