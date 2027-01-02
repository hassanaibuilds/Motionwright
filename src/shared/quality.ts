import { z } from 'zod'
import { VersionId } from './outputs'
import { QUALITY_CHECKS, QualityCheckId } from './quality-checks'
import { Review, reviewBlocks } from './review'

export * from './quality-checks'

/** The quality gate (spec 069, ADR 0035): what each check says, and what the whole video gets. */
export const CheckStatus = z.enum(['passed', 'failed', 'look', 'not-measured'])
export type CheckStatus = z.infer<typeof CheckStatus>

export const QualityItem = z.object({
  check: QualityCheckId,
  status: CheckStatus,
  /** One plain sentence. For `not-measured`: why. */
  message: z.string().max(400),
  /** How the agent fixes it. */
  fix: z.string().max(400).optional(),
  /** Seconds in the film where it happens. */
  at: z.array(z.number().min(0)).max(20).default([]),
  /** The user asked for it: their own words, checked against the chat. Generic failures only. */
  excuse: z.string().max(500).optional(),
  /** The reviewer accepts it, with this reason. Generic findings only. */
  accepted: z.string().max(600).optional(),
})
export type QualityItem = z.infer<typeof QualityItem>

export const QualityResult = z.enum([
  'passed',
  'look',
  'not-passed',
  'not-checked',
  'waiting',
  'not-reviewed',
])
export type QualityResult = z.infer<typeof QualityResult>

/** Saved as `quality.json` in the version's folder. */
export const Quality = z.object({
  versionId: VersionId,
  result: QualityResult,
  checkedAt: z.iso.datetime(),
  items: z.array(QualityItem),
  /** Read from `review.json`; the result above already counts it. */
  review: Review.optional(),
})
export type Quality = z.infer<typeof Quality>

export const QUALITY_LABELS: Record<QualityResult, string> = {
  passed: 'Passed',
  look: 'Needs a look',
  'not-passed': 'Not passed',
  'not-checked': 'Not checked',
  waiting: 'Waiting for review',
  'not-reviewed': 'Not reviewed',
}

/** The user asked for it, or the reviewer gave a reason for it. */
export const isAccepted = (i: QualityItem): boolean =>
  i.excuse !== undefined || i.accepted !== undefined

const blocks = (i: QualityItem): boolean => {
  const { level } = QUALITY_CHECKS[i.check]
  return i.status === 'failed' && (level === 'broken' || (level === 'generic' && !isAccepted(i)))
}

/** The video's result from its checks. A check that did not run never counts as passed. */
export function resultOf(items: readonly QualityItem[]): QualityResult {
  if (items.length === 0) return 'not-checked'
  if (items.some(blocks)) return 'not-passed'
  const unsure = items.some(
    (i) =>
      QUALITY_CHECKS[i.check].level !== 'info' &&
      ((i.status === 'look' && !isAccepted(i)) || i.status === 'not-measured'),
  )
  return unsure ? 'look' : 'passed'
}

/** Something is broken: that is fixed first, before anyone reviews the film. */
export const isBroken = (items: readonly QualityItem[]): boolean =>
  items.some((i) => i.status === 'failed' && QUALITY_CHECKS[i.check].level === 'broken')

/** Gate and review together. Without a finished review a film is never "Passed" (ADR 0035). */
export function withReview(q: Quality, review: Review | undefined): Quality {
  const why = new Map(
    review?.status === 'reviewed'
      ? review.answer.generic.flatMap((g) => (g.accept ? [[g.check, g.reason] as const] : []))
      : [],
  )
  const items = q.items.map((i) =>
    QUALITY_CHECKS[i.check].level === 'generic' && i.status !== 'passed' && why.has(i.check)
      ? { ...i, accepted: why.get(i.check) }
      : i,
  )
  const gate = resultOf(items)
  const result = (): QualityResult => {
    if (gate === 'not-passed' || gate === 'not-checked') return gate
    if (reviewBlocks(review)) return 'not-passed'
    if (review?.status === 'reviewed') return gate
    return review?.status === 'waiting' ? 'waiting' : 'not-reviewed'
  }
  return { ...q, items, result: result(), ...(review ? { review } : {}) }
}
