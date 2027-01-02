import { z } from 'zod'
import { QUALITY_CHECKS, QualityCheckId } from '@shared/quality'
import { VersionId } from '@shared/outputs'
import { ToolManifest } from '@shared/tools/manifest'
import { MissedCheck } from '../../../quality/mistakes'

const GENERIC = Object.entries(QUALITY_CHECKS).flatMap(([id, c]) =>
  c.level === 'generic' ? [id] : [],
)
const base = {
  pack: 'video',
  version: '1.0.0',
  core: false,
  risk: 'local' as const,
}
const Words = z
  .string()
  .trim()
  .min(5)
  .max(500)
  .describe("The user's own words, copied exactly from their message in this chat.")

export const ExcuseInput = z.object({
  outputId: z.uuid(),
  versionId: VersionId.optional().describe('Left out = the current version.'),
  check: QualityCheckId.describe(`One of: ${GENERIC.join(', ')}.`),
  quote: Words,
})
export const videoExcuse = ToolManifest.parse({
  ...base,
  name: 'video_excuse',
  label: 'Noting what you asked for',
  summary:
    'Accept one look-alike finding of the quality check because the user asked for exactly that, with their own words as proof.',
  description:
    'For a "generic" finding only (same headline place, slide-deck look, long still stretch) that the user wanted. `quote` must be the exact words of a user message in this chat; the app checks it. Broken findings cannot be accepted. It holds for this version only: a new render is checked again.',
  keywords: ['excuse', 'accept', 'quality', 'on purpose', 'wanted', 'finding', 'not passed'],
  examples: [
    'the headline should stay in the same place, I want that',
    'keep the long still shot at the end, it is on purpose',
  ],
})

export const SkipReviewInput = z.object({
  name: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .describe("The video's work folder name (or the b-roll title)."),
  outputId: z
    .uuid()
    .optional()
    .describe('Only for a final that is already waiting for its review.'),
  versionId: VersionId.optional(),
  quote: Words,
})
export const videoSkipReview = ToolManifest.parse({
  ...base,
  name: 'video_skip_review',
  label: 'Leaving out the review',
  summary:
    'Leave out the review by the second agent for one video, because the user asked for that.',
  description:
    'Every final video is reviewed by a second agent. When the user does not want that for a video, call this before the final render, with their exact words as `quote`; the app checks them. The video is then marked "Not reviewed", never "Passed". Give outputId and versionId for a video that is waiting for its review.',
  keywords: ['skip', 'no review', 'without review', 'reviewer', 'second agent', 'save usage'],
  examples: [
    'skip the review for this video, I just need it quickly',
    'do not use the second agent on this one',
  ],
})

export const ProblemInput = z.object({
  outputId: z.uuid(),
  versionId: VersionId.optional().describe('Left out = the current version.'),
  words: Words,
  check: MissedCheck.describe(
    'The check that should have seen it, or "none" when no check covers it.',
  ),
  rule: z.string().trim().min(5).max(300).describe('What to do differently from now on, one line.'),
})
export const videoReportProblem = ToolManifest.parse({
  ...base,
  name: 'video_report_problem',
  label: 'Remembering the problem',
  summary:
    'Remember a mistake the user found in a finished video that the quality check had missed, so it is not missed again.',
  description:
    'Call it when the user names something wrong in a video that had passed or only needed a look. Saves their words and your rule in LESSONS.md and counts which check missed it (on this computer only). Then fix the video.',
  keywords: ['problem', 'mistake', 'wrong', 'missed', 'lesson', 'report', 'bug in the video'],
  examples: [
    'the text at the end is cut off, how did you miss that?',
    'there is a black flash at 12 seconds in the finished video',
  ],
})
