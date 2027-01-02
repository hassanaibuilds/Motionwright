import { isBroken } from '@shared/quality'
import type { Quality } from '@shared/quality'
import { reviewBlocks } from '@shared/review'
import type { Review } from '@shared/review'
import type { Output, OutputVersion } from '@shared/outputs'
import type { JobRunContext } from '../tools/types'
import type { CreativeHost } from '../verify/host'
import { hyperframesTools } from '../verify/modules'
import { isJoined } from '../verify/version-times'
import { readFilm } from '../quality/film'
import type { Film } from '../quality/film'
import type { VersionRef } from '../quality/store'
import { failedFinals } from '../quality/rounds'
import { reviewFilm } from './review'
import { readReview, saveReview, skippedWith } from './store'

export type Ctx = Pick<JobRunContext, 'sessionDir' | 'modulePath' | 'signal' | 'outputs' | 'report'>

const none = (why: string): Review => ({ status: 'none', why })
const isPart = (v: OutputVersion): boolean =>
  (v.source ?? []).some((s) => s.includes('/segments/')) && !isJoined(v.source, v.note)

const filmOf = (ctx: Ctx, output: Output, version: OutputVersion): Promise<Film> => {
  const rel = version.files.find((f) => /\.(mp4|mov|webm)$/i.test(f)) ?? ''
  const video = ctx.outputs.absolutePath(output.sessionId, output.id, rel)
  return readFilm({ sessionDir: ctx.sessionDir, output, version, video })
}

/**
 * The final before this one in the same fix round: the user has not written since. The videos of a batch share one
 * output but are not versions of each other.
 */
export async function finalBefore(
  ctx: Ctx,
  output: Output,
  ref: VersionRef,
  round: string | undefined,
): Promise<OutputVersion | undefined> {
  if (!round || (await failedFinals(ctx.sessionDir, round)) === 0) return undefined
  const finals = output.versions.filter((v) => v.stage === 'final')
  const at = finals.findIndex((v) => v.id === ref.versionId)
  return finals[at]?.source?.some((s) => s.includes('/batch/')) ? undefined : finals[at - 1]
}

/** That final with its review, when the review stopped it. */
async function before(ctx: Ctx, output: Output, ref: VersionRef, round: string | undefined) {
  const last = await finalBefore(ctx, output, ref, round)
  const review = last && (await readReview(ctx.outputs, { ...ref, versionId: last.id }))
  return last && reviewBlocks(review) && review
    ? { film: await filmOf(ctx, output, last), review }
    : undefined
}

async function decide(
  host: CreativeHost,
  ctx: Ctx,
  ref: VersionRef,
  quality: Quality,
  round: string | undefined,
): Promise<Review> {
  const output = await ctx.outputs.get(ref.sessionId, ref.outputId)
  const version = output?.versions.find((v) => v.id === ref.versionId)
  if (!output || !version) return none('The video is gone.')
  if (isPart(version))
    return none('This is one part. The whole video is reviewed when it is joined.')
  const quote = round && (await skippedWith(ctx.sessionDir, round))
  if (quote) return { status: 'none', why: 'You asked for no review.', quote }
  if (!host.review) return none('There is no reviewer.')
  const found = await hyperframesTools(ctx.modulePath)
  if (!found.ok) return none(found.error)
  ctx.report({ step: 'A second agent is reviewing' })
  const earlier = await before(ctx, output, ref, round)
  return reviewFilm(
    {
      ...host.review,
      ...{ host, ffmpeg: found.tools.ffmpeg, signal: ctx.signal, flip: () => Math.random() < 0.5 },
    },
    {
      ...{ sessionDir: ctx.sessionDir, film: await filmOf(ctx, output, version), quality },
      ...(earlier ? { before: earlier } : {}),
    },
  )
}

/** Reviews a final that nothing broken stops, and saves the review. A cancel is passed on. */
export async function reviewVersion(
  host: CreativeHost,
  ctx: Ctx,
  ref: VersionRef,
  quality: Quality,
  round: string | undefined,
): Promise<Review> {
  const known = await readReview(ctx.outputs, ref)
  if (known && known.status !== 'waiting') return known
  const review = isBroken(quality.items)
    ? none('Something is broken. That is fixed first.')
    : await decide(host, ctx, ref, quality, round).catch((e: unknown) => {
        if (ctx.signal.aborted) throw e
        return none((e instanceof Error ? e.message : String(e)).slice(0, 300))
      })
  await saveReview(ctx.outputs, ref, review).catch(() => undefined)
  return review
}
