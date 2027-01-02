import type { Job } from '@shared/jobs'
import { checkTheUnchecked } from '../quality/recheck'

/** How often a review that waited for the usage limit is looked at again. */
const EVERY_MS = 600_000

/** Finishes what a restart cut off now, and later each review whose time has come. Returns the stop. */
export async function keepReviewing(
  outputs: Parameters<typeof checkTheUnchecked>[0],
  enqueue: Parameters<typeof checkTheUnchecked>[1],
  jobs: () => Promise<Job[]>,
  log: (what: string, e: unknown) => void,
): Promise<() => void> {
  const run = (boot: boolean): Promise<unknown> =>
    checkTheUnchecked(outputs, enqueue, { boot, jobs }).catch((e: unknown) =>
      log('quality re-check failed', e),
    )
  await run(true)
  const timer = setInterval(() => void run(false), EVERY_MS)
  timer.unref()
  return () => clearInterval(timer)
}
