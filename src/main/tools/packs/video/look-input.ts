import { z } from 'zod'
import { VersionId } from '@shared/outputs'
import { MAX_MOMENTS } from '../../../timeline/moments'
import { WorkName } from '../../../verify/workspace'
import { SegmentNumber } from './segments'

/** Most frames, width of one frame and columns of each view. */
export const VIEWS = {
  overview: { max: MAX_MOMENTS, cell: 320, columns: 6 },
  phone: { max: 8, cell: 360, columns: 4 },
  strip: { max: 10, cell: 320, columns: 5 },
  full: { max: 1, cell: 0, columns: 1 },
} as const

export const VideoLookInput = z.strictObject({
  name: WorkName,
  segment: SegmentNumber.optional(),
  view: z
    .enum(['overview', 'phone', 'strip', 'full'])
    .default('overview')
    .describe(
      'overview: the moments of TIMELINE.json. phone: 360 px wide, to judge readability. strip: 10 frames between from and to, to judge one move. full: one frame at full size.',
    ),
  at: z
    .array(z.union([z.number().min(0), z.string().min(1).max(80)]))
    .min(1)
    .max(MAX_MOMENTS)
    .optional()
    .describe('Seconds, or event ids of TIMELINE.json. Left out: the app picks the moments.'),
  from: z.number().min(0).optional(),
  to: z.number().positive().optional(),
  rendered: z
    .strictObject({ outputId: z.uuid(), versionId: VersionId.optional() })
    .optional()
    .describe(
      'Look at a rendered video instead of the page. Left out: the page, no render needed.',
    ),
})
