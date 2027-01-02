import { isAccepted, QUALITY_CHECKS } from '@shared/quality'
import type { Quality, QualityItem, QualityResult } from '@shared/quality'

export const BADGE_VARIANT = {
  passed: 'success',
  look: 'warning',
  'not-passed': 'error',
  'not-checked': 'neutral',
  waiting: 'info',
  'not-reviewed': 'neutral',
} as const satisfies Record<QualityResult, string>

export type QualityGroup = { id: string; title: string; items: QualityItem[] }

/** The result's reasons in reading order. Hints for the agent (`info`) are left out. */
export function qualityGroups(q: Quality): QualityGroup[] {
  const shown = q.items.filter((i) => QUALITY_CHECKS[i.check].level !== 'info')
  const of = (id: string, title: string, keep: (i: QualityItem) => boolean): QualityGroup => ({
    ...{ id, title, items: shown.filter(keep) },
  })
  return [
    of('failed', 'Problems', (i) => i.status === 'failed' && !isAccepted(i)),
    of('look', 'Needs a look', (i) => i.status === 'look' && !isAccepted(i)),
    of('skipped', 'Not checked', (i) => i.status === 'not-measured'),
    of('excused', 'You asked for it', (i) => i.excuse !== undefined),
    of('accepted', 'Accepted by the reviewer', (i) => !i.excuse && i.accepted !== undefined),
    of('passed', 'Passed', (i) => i.status === 'passed'),
  ].filter((g) => g.items.length > 0)
}

/** 75.4 → "1:15". */
export const clock = (seconds: number): string =>
  `${String(Math.floor(seconds / 60))}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`
