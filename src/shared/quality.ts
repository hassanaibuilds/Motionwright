import { z } from 'zod'
import { VersionId } from './outputs'

/** The quality gate (spec 069, ADR 0035): what each check says, and what the whole video gets. */
export const CheckStatus = z.enum(['passed', 'failed', 'look', 'not-measured'])
export type CheckStatus = z.infer<typeof CheckStatus>

/** `broken` and `generic` may block; `look` never does; `info` is only shown to the agent. */
export type CheckLevel = 'broken' | 'generic' | 'look' | 'info'

/** Every check of the gate: how bad a failure is, and its name for the user. */
export const QUALITY_CHECKS = {
  fonts: { level: 'broken', title: 'Fonts and letters' },
  page: { level: 'broken', title: 'Page errors and missing files' },
  layout: { level: 'broken', title: 'Text cut off or overlapping' },
  reading: { level: 'broken', title: 'Easy to read' },
  format: { level: 'broken', title: 'Size, length and frame rate' },
  redraw: { level: 'broken', title: 'Same picture every time' },
  blank: { level: 'broken', title: 'Blank or flickering frames' },
  flashes: { level: 'broken', title: 'Safe flashing' },
  sound: { level: 'broken', title: 'Planned sound is there' },
  loudness: { level: 'broken', title: 'Loudness' },
  facts: { level: 'look', title: 'Numbers have a source' },
  'headline-place': { level: 'generic', title: 'Headline moves around' },
  'slide-deck': { level: 'generic', title: 'Not a slide deck' },
  stillness: { level: 'generic', title: 'No long still stretch' },
  rhythm: { level: 'look', title: 'Layout and opening' },
  safe: { level: 'look', title: 'Inside the safe area' },
  craft: { level: 'info', title: 'Craft hints' },
  'still-time': { level: 'info', title: 'Total still time' },
  'other-frames': { level: 'info', title: 'Frames outside an edit' },
} as const satisfies Record<string, { level: CheckLevel; title: string }>
export const QualityCheckId = z.enum(
  Object.keys(QUALITY_CHECKS) as [keyof typeof QUALITY_CHECKS, ...(keyof typeof QUALITY_CHECKS)[]],
)
export type QualityCheckId = z.infer<typeof QualityCheckId>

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
})
export type QualityItem = z.infer<typeof QualityItem>

export const QualityResult = z.enum(['passed', 'look', 'not-passed', 'not-checked'])
export type QualityResult = z.infer<typeof QualityResult>

/** Saved as `quality.json` in the version's folder. */
export const Quality = z.object({
  versionId: VersionId,
  result: QualityResult,
  checkedAt: z.iso.datetime(),
  items: z.array(QualityItem),
})
export type Quality = z.infer<typeof Quality>

export const QUALITY_LABELS: Record<QualityResult, string> = {
  passed: 'Passed',
  look: 'Needs a look',
  'not-passed': 'Not passed',
  'not-checked': 'Not checked',
}

const blocks = (i: QualityItem): boolean => {
  const { level } = QUALITY_CHECKS[i.check]
  return i.status === 'failed' && (level === 'broken' || (level === 'generic' && !i.excuse))
}

/** The video's result from its checks. A check that did not run never counts as passed. */
export function resultOf(items: readonly QualityItem[]): QualityResult {
  if (items.length === 0) return 'not-checked'
  if (items.some(blocks)) return 'not-passed'
  const unsure = items.some(
    (i) =>
      QUALITY_CHECKS[i.check].level !== 'info' &&
      ((i.status === 'look' && !i.excuse) || i.status === 'not-measured'),
  )
  return unsure ? 'look' : 'passed'
}
