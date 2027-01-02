import type { QualityCheckId, QualityItem } from '@shared/quality'
import { item } from './item'

/**
 * Runs one group of checks. When it crashes or takes too long, each of its checks is "not measured" with the
 * reason: never passed.
 */
export async function guarded(
  checks: readonly QualityCheckId[],
  ms: number,
  signal: AbortSignal,
  work: (signal: AbortSignal) => Promise<QualityItem[]>,
): Promise<QualityItem[]> {
  const late = AbortSignal.timeout(ms)
  const both = AbortSignal.any([signal, late])
  const cut = new Promise<never>((_, no) =>
    both.addEventListener('abort', () => no(new Error('It took too long.')), { once: true }),
  )
  try {
    return await Promise.race([work(both), cut])
  } catch (e) {
    if (signal.aborted) throw e
    const why = late.aborted ? 'It took too long.' : e instanceof Error ? e.message : String(e)
    return checks.map((c) => item(c, 'not-measured', why))
  }
}
