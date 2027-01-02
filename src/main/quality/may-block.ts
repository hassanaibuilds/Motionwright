import { QUALITY_CHECKS } from '@shared/quality'
import type { QualityCheckId, QualityItem } from '@shared/quality'

/** Films up to this long count as short; the good examples are all shorter. */
export const SHORT_SECONDS = 90

/**
 * Which checks have earned the right to block (spec 069; numbers in docs/research/quality-calibration.md). A check
 * that is not here, or not for this length, can only say "needs a look". Broken checks measure facts, so they
 * hold for any length.
 */
const MAY_BLOCK: Partial<Record<QualityCheckId, 'any' | 'short'>> = {
  fonts: 'any',
  page: 'any',
  layout: 'any',
  format: 'any',
  redraw: 'any',
  blank: 'any',
  flashes: 'any',
  sound: 'any',
  'headline-place': 'short',
}

/** Turns a failure into "needs a look" where the check may not block yet. */
export function withRights(item: QualityItem, seconds: number): QualityItem {
  if (item.status !== 'failed') return item
  const right = MAY_BLOCK[item.check]
  const may = right === 'any' || (right === 'short' && seconds <= SHORT_SECONDS)
  return may && QUALITY_CHECKS[item.check].level !== 'look' ? item : { ...item, status: 'look' }
}
