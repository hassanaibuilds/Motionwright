import { QUALITY_CHECKS, QUALITY_LABELS } from '@shared/quality'
import type { Quality, QualityItem } from '@shared/quality'

const line = (i: QualityItem): string =>
  `- ${QUALITY_CHECKS[i.check].title} [${i.check}]: ${i.message}${i.fix ? ` Fix: ${i.fix}` : ''}`.slice(
    0,
    330,
  )

/** The gate's result in words for the agent: what failed, what needs a look, what was not checked. */
export function report(q: Quality, short = false): string {
  const of = (s: QualityItem['status']): QualityItem[] =>
    q.items.filter((i) => i.status === s && QUALITY_CHECKS[i.check].level !== 'info')
  const [failed, look, skipped] = [of('failed'), of('look'), of('not-measured')]
  const head = `Quality of ${q.versionId}: ${QUALITY_LABELS[q.result]}.`
  if (short)
    return `${head}${failed.length ? ` Failed: ${failed.map((i) => QUALITY_CHECKS[i.check].title).join(', ')}.` : ''}`
  return [
    head,
    ...(failed.length ? ['Failed:', ...failed.map(line)] : []),
    ...(look.length ? ['Needs a look:', ...look.map(line)] : []),
    ...(skipped.length
      ? [`Not checked: ${skipped.map((i) => QUALITY_CHECKS[i.check].title).join(', ')}.`]
      : []),
  ].join('\n')
}
