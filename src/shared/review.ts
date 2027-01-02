import { z } from 'zod'
import { QualityCheckId } from './quality-checks'

/** The independent reviewer's form (spec 070, ADR 0035). The app decides from it; scores only inform. */
const Line = z.string().trim().min(1).max(600)
const Seconds = z.number().min(0).nullable()

export const ProblemLevel = z.enum(['must', 'should', 'small'])
export type ProblemLevel = z.infer<typeof ProblemLevel>

export const ReviewProblem = z.object({
  level: ProblemLevel,
  /** Seconds in the film; null when it is about the whole film. */
  at: Seconds,
  what: Line,
  why: Line,
  fix: Line,
})
export type ReviewProblem = z.infer<typeof ReviewProblem>

const Score = z.number().int().min(1).max(10)
export const ReviewScores = z.object({
  idea: Score,
  story: Score,
  look: Score,
  motion: Score,
  clarity: Score,
})

/** What was wrong in the version before, and how it is now. */
export const RecheckState = z.enum(['fixed', 'partly', 'still'])
/** `unknown`: the reviewer said nothing about it. */
export const RecheckLine = z.object({
  what: Line,
  state: z.enum([...RecheckState.options, 'unknown']),
})

/** The reviewer's whole answer. */
export const ReviewAnswer = z.object({
  missed: z.array(Line).max(12),
  scores: ReviewScores,
  problems: z.array(ReviewProblem).max(12),
  /** A view on each generic finding of the gate. */
  generic: z
    .array(z.object({ check: QualityCheckId, accept: z.boolean(), reason: Line }))
    .max(8)
    .default([]),
  weakest: z.object({ at: Seconds, why: Line }),
  /** Only when two versions were shown: one entry per earlier problem, by its number. */
  earlier: z
    .array(z.object({ n: z.number().int().min(1), state: RecheckState }))
    .max(12)
    .default([]),
  better: z.enum(['A', 'B', 'same']).optional(),
})
export type ReviewAnswer = z.infer<typeof ReviewAnswer>

const Tokens = z.object({ input: z.number().int().min(0), output: z.number().int().min(0) })

/** Saved as `review.json` next to the version. */
export const Review = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('reviewed'),
    reviewedAt: z.iso.datetime(),
    /** What the film is about, written before the reviewer had the direction. */
    about: z.string().max(600),
    answer: ReviewAnswer,
    earlier: z.array(RecheckLine).default([]),
    /** The version it was compared with and which one is better. */
    compared: z
      .object({ versionId: z.string(), better: z.enum(['this', 'that', 'same']) })
      .optional(),
    tokens: Tokens,
  }),
  /**
   * Not done yet: `turn` = its own job does it now (or after a restart), `limit` = the usage limit was reached and
   * it runs at `until`.
   */
  z.object({
    status: z.literal('waiting'),
    for: z.enum(['turn', 'limit']),
    until: z.iso.datetime().optional(),
  }),
  /** No review, and why. Never counts as passed. */
  z.object({
    status: z.literal('none'),
    why: z.string().max(300),
    /** The user's own words when they asked for no review. */
    quote: z.string().max(500).optional(),
  }),
])
export type Review = z.infer<typeof Review>
export type Reviewed = Extract<Review, { status: 'reviewed' }>

/** A named problem decides, never a score: something must be fixed, or an earlier one still is there. */
export const reviewBlocks = (r: Review | undefined): boolean =>
  mustFix(r).length > 0 || (r?.status === 'reviewed' && r.earlier.some((e) => e.state === 'still'))

export const mustFix = (r: Review | undefined): ReviewProblem[] =>
  r?.status === 'reviewed' ? r.answer.problems.filter((p) => p.level === 'must') : []
