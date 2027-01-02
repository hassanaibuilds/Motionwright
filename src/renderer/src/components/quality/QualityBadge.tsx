import type { ReactNode } from 'react'
import { Badge } from '@astryxdesign/core/Badge'
import { QUALITY_LABELS } from '@shared/quality'
import type { QualityResult } from '@shared/quality'
import { BADGE_VARIANT } from '../../lib/quality/quality-view'

/** The quality result in words; the colour only repeats it. */
export function QualityBadge({ result }: { result: QualityResult }): ReactNode {
  return <Badge label={QUALITY_LABELS[result]} variant={BADGE_VARIANT[result]} />
}
