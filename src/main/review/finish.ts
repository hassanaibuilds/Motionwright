import { withReview } from '@shared/quality'
import type { Quality } from '@shared/quality'
import type { JobResult, JobRunContext } from '../tools/types'
import type { CreativeHost } from '../verify/host'
import { checkVersion } from '../quality/after-render'
import { stampPages } from '../quality/film'
import { report } from '../quality/report'
import { MAX_FAILED_FINALS, noteFailedFinal, SHOW_USER } from '../quality/rounds'
import { readQuality } from '../quality/store'
import type { VersionRef } from '../quality/store'
import { reviewVersion } from './after-gate'
import type { Ctx } from './after-gate'

/** The gate, then the review. What was already done before a restart is not done again. */
export async function finishVersion(
  host: CreativeHost,
  ctx: Ctx,
  ref: VersionRef,
  round?: string,
): Promise<Quality> {
  const quality = (await readQuality(ctx.outputs, ref)) ?? (await checkVersion(host, ctx, ref))
  return withReview(quality, await reviewVersion(host, ctx, ref, quality, round))
}

/** A worse second version that does not pass either: the one before is shown again. */
async function showBetter(ctx: Ctx, ref: VersionRef, q: Quality): Promise<string[]> {
  const c = q.review?.status === 'reviewed' ? q.review.compared : undefined
  if (q.result !== 'not-passed' || c?.better !== 'that') return []
  await ctx.outputs.makeCurrent(ref.sessionId, ref.outputId, c.versionId)
  return [
    `${c.versionId} is the better of the two and is the current version again. Show that one.`,
  ]
}

/**
 * Every final video goes through the gate and the review before its job ends, so the agent cannot skip them
 * (ADR 0035). The result joins the job's summary. Both share one fix round.
 */
export async function withGate(
  host: CreativeHost,
  ctx: JobRunContext,
  sessionId: string,
  done: JobResult,
  /** The video's key in `rounds.ts`. */
  round?: string,
): Promise<JobResult> {
  const lines: string[] = []
  let failed = false
  for (const h of done.handles) {
    const ref = { sessionId, ...h }
    if (!(await readQuality(ctx.outputs, ref))) {
      const output = await ctx.outputs.get(sessionId, h.outputId)
      const made = output?.versions.find((v) => v.id === h.versionId)
      await stampPages(ctx.sessionDir, made?.source ?? [], h)
    }
    const q = await finishVersion(host, ctx, ref, round)
    failed ||= q.result === 'not-passed'
    lines.push(report(q, done.handles.length > 1), ...(await showBetter(ctx, ref, q)))
  }
  if (failed) {
    const n = round ? await noteFailedFinal(ctx.sessionDir, round) : MAX_FAILED_FINALS
    lines.unshift(
      n < MAX_FAILED_FINALS ? 'Fix what failed and render the final once more.' : SHOW_USER,
    )
  }
  return { ...done, summary: [done.summary, ...lines].join('\n').slice(0, 2000) }
}
