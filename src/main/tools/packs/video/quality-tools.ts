import { QUALITY_CHECKS, QUALITY_LABELS } from '@shared/quality'
import type { ToolOutcome } from '@shared/tools/manifest'
import { reviewBlocks } from '@shared/review'
import { noteMistake } from '../../../quality/mistakes'
import { userSaid } from '../../../quality/quote'
import { readQuality, saveQuality, withItems } from '../../../quality/store'
import { defineTool } from '../../types'
import type { ToolContext, ToolDefinition } from '../../types'
import {
  ExcuseInput,
  ProblemInput,
  SkipReviewInput,
  videoExcuse,
  videoReportProblem,
  videoSkipReview,
} from './quality-manifest'
import { noteDisagreement } from '../../../review/disagreements'
import { readResult, readReview, saveReview, skipReview } from '../../../review/store'

/** What the user wrote in a chat, one text per message. */
export type UserTexts = (sessionId: string) => Promise<string[]>

const fail = (error: string, fix: string): ToolOutcome => ({ status: 'error', error, fix })
const NOT_SAID = fail(
  'The user did not write these words in this chat.',
  'Copy at least three words exactly from one of their messages, or ask them.',
)

const disagree = (
  ctx: ToolContext,
  kind: 'missed' | 'wanted',
  ref: { outputId: string; versionId: string },
  words: string,
): Promise<void> =>
  noteDisagreement(ctx.dataDir, {
    ...{ at: new Date().toISOString(), kind, words },
    ...{ outputId: ref.outputId, versionId: ref.versionId },
  })

async function versionOf(ctx: ToolContext, outputId: string, versionId: string | undefined) {
  const out = await ctx.outputs.get(ctx.session.id, outputId)
  const id = versionId ?? out?.current
  return out?.kind === 'video' && id && out.versions.some((v) => v.id === id)
    ? { sessionId: ctx.session.id, outputId, versionId: id }
    : undefined
}

export const videoExcuseTool = (userTexts: UserTexts): ToolDefinition =>
  defineTool({
    manifest: videoExcuse,
    input: ExcuseInput,
    run: async ({ outputId, versionId, check, quote }, ctx) => {
      const ref = await versionOf(ctx, outputId, versionId)
      const quality = ref && (await readQuality(ctx.outputs, ref))
      if (!ref || !quality) return fail('That video has no quality result.', 'Check the ids.')
      if (QUALITY_CHECKS[check].level !== 'generic')
        return fail(`"${QUALITY_CHECKS[check].title}" cannot be accepted.`, 'Fix it instead.')
      const found = quality.items.find((i) => i.check === check)
      if (found?.status !== 'failed' && found?.status !== 'look')
        return fail('That check has no finding to accept.', 'Leave it.')
      if (!userSaid(await userTexts(ctx.session.id), quote)) return NOT_SAID
      const items = quality.items.map((i) => (i === found ? { ...i, excuse: quote } : i))
      await saveQuality(ctx.outputs, ref, withItems(quality, items))
      const next = (await readResult(ctx.outputs, ref)) ?? quality
      const review = next.review?.status === 'reviewed' ? next.review.answer.generic : []
      if (review.some((g) => g.check === check && !g.accept))
        await disagree(ctx, 'wanted', ref, quote)
      return {
        status: 'ok',
        summary: `Accepted for ${ref.versionId} because the user asked for it. The video is now: ${QUALITY_LABELS[next.result]}.`,
        handles: [{ outputId, versionId: ref.versionId }],
      }
    },
  })

export const videoSkipReviewTool = (userTexts: UserTexts): ToolDefinition =>
  defineTool({
    manifest: videoSkipReview,
    input: SkipReviewInput,
    run: async ({ name, outputId, versionId, quote }, ctx) => {
      if (!userSaid(await userTexts(ctx.session.id), quote)) return NOT_SAID
      await skipReview(ctx.sessionDir, name, quote)
      const ref = outputId && (await versionOf(ctx, outputId, versionId))
      if (ref && (await readReview(ctx.outputs, ref))?.status === 'waiting')
        await saveReview(ctx.outputs, ref, {
          ...{ status: 'none', why: 'You asked for no review.', quote },
        })
      return {
        status: 'ok',
        summary: `"${name}" will not be reviewed. Its finals are marked "Not reviewed".`,
        handles: [],
      }
    },
  })

export const videoReportProblemTool = (userTexts: UserTexts): ToolDefinition =>
  defineTool({
    manifest: videoReportProblem,
    input: ProblemInput,
    run: async (input, ctx) => {
      const ref = await versionOf(ctx, input.outputId, input.versionId)
      if (!ref) return fail('That video is not there.', 'Check the ids.')
      if (!userSaid(await userTexts(ctx.session.id), input.words)) return NOT_SAID
      const review = await readReview(ctx.outputs, ref)
      if (review?.status === 'reviewed' && !reviewBlocks(review))
        await disagree(ctx, 'missed', ref, input.words)
      const n = await noteMistake({
        ...{ sessionDir: ctx.sessionDir, dataDir: ctx.dataDir, now: new Date() },
        ...{ check: input.check, words: input.words, rule: input.rule, outputId: ref.outputId },
      })
      return {
        status: 'ok',
        summary: `Saved in LESSONS.md. Missed by "${input.check}" ${String(n)} time${n === 1 ? '' : 's'} so far. Now fix the video.`,
        handles: [],
      }
    },
  })
