import { z } from 'zod'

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
