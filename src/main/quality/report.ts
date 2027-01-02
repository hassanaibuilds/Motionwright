import { QUALITY_CHECKS, QUALITY_LABELS } from '@shared/quality'
import type { Quality, QualityItem } from '@shared/quality'
import { mustFix, reviewBlocks } from '@shared/review'
import type { ReviewProblem } from '@shared/review'

const line = (i: QualityItem): string =>
  `- ${QUALITY_CHECKS[i.check].title} [${i.check}]: ${i.message}${i.fix ? ` Fix: ${i.fix}` : ''}`.slice(
    0,
    330,
  )

const when = (at: number | null): string => (at === null ? '' : ` at ${at.toFixed(1)} s`)

/** The second agent's view. What must be fixed comes first and is never cut. */
function reviewLines(q: Quality): string[] {
  const r = q.review
  if (!r) return []
  if (r.status === 'waiting')
    return [
      r.for === 'limit'
        ? 'Review: waiting, the usage limit is reached. It runs by itself when the limit resets.'
        : 'The review has not finished yet.',
    ]
  if (r.status === 'none') return [`Not reviewed: ${r.why}`]
  const of = (level: ReviewProblem['level']): string[] =>
    r.answer.problems
      .filter((p) => p.level === level)
      .map((p) => `- ${p.what}${when(p.at)}. Fix: ${p.fix}`.slice(0, 260))
  const [must, should] = [of('must'), of('should')]
  const old = r.earlier.filter((e) => e.state !== 'fixed')
  return [
    `Review by a second agent. It saw: ${r.about}`.slice(0, 300),
    ...(must.length ? ['Must fix:', ...must] : ['Nothing must be fixed.']),
    ...old.map((e) => `- Earlier problem, ${e.state}: ${e.what}`.slice(0, 200)),
    ...(should.length ? ['Should fix:', ...should.slice(0, 3)] : []),
    `Weakest shot${when(r.answer.weakest.at)}: ${r.answer.weakest.why}`.slice(0, 200),
  ]
}

/** The gate's result in words for the agent: what failed, what needs a look, what was not checked. */
export function report(q: Quality, short = false): string {
  const of = (s: QualityItem['status']): QualityItem[] =>
    q.items.filter((i) => i.status === s && QUALITY_CHECKS[i.check].level !== 'info')
  const [failed, look, skipped] = [of('failed'), of('look'), of('not-measured')]
  const head = `Quality of ${q.versionId}: ${QUALITY_LABELS[q.result]}.`
  if (short)
    return `${head}${
      reviewBlocks(q.review)
        ? ` Must fix: ${mustFix(q.review)
            .map((p) => p.what)
            .join('; ')
            .slice(0, 300)}.`
        : ''
    }${failed.length ? ` Failed: ${failed.map((i) => QUALITY_CHECKS[i.check].title).join(', ')}.` : ''}`
  return [
    head,
    ...(failed.length ? ['Failed:', ...failed.map(line)] : []),
    ...reviewLines(q),
    ...(look.length ? ['Needs a look:', ...look.map(line)] : []),
    ...(skipped.length
      ? [`Not checked: ${skipped.map((i) => QUALITY_CHECKS[i.check].title).join(', ')}.`]
      : []),
  ].join('\n')
}
