import type { ProblemLevel, Reviewed } from '@shared/review'

export const LEVEL_LABELS: Record<ProblemLevel, string> = {
  must: 'Must fix',
  should: 'Should fix',
  small: 'Small',
}
export const EARLIER_LABELS: Record<Reviewed['earlier'][number]['state'], string> = {
  fixed: 'Fixed',
  partly: 'Partly fixed',
  still: 'Still there',
  unknown: 'Not mentioned again',
}

/** Scores only inform: they move between runs. */
export const scoreLine = (s: Reviewed['answer']['scores']): string =>
  `Scores out of 10 (they only inform): idea ${String(s.idea)}, story ${String(s.story)}, look ${String(s.look)}, motion ${String(s.motion)}, clarity ${String(s.clarity)}.`

export const tokenLine = (t: Reviewed['tokens']): string =>
  `This review used ${(t.input + t.output).toLocaleString('en-US')} tokens of your plan.`
