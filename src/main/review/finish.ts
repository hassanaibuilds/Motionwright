import { isBroken, withReview } from '@shared/quality'
import type { Quality } from '@shared/quality'
import type { JobResult, JobRunContext } from '../tools/types'
import type { CreativeHost } from '../verify/host'
import { checkVersion } from '../quality/after-render'
import { stampPages } from '../quality/film'
import { report } from '../quality/report'
import { MAX_FAILED_FINALS, noteFailedFinal, SHOW_USER } from '../quality/rounds'
import { readQuality } from '../quality/store'
import type { VersionRef } from '../quality/store'
import { wasStopped } from '../tools/stopped'
import { finalBefore, reviewVersion } from './after-gate'
import type { Ctx } from './after-gate'
import { readReview, saveReview } from './store'

/** A worse second version that does not pass either: the one before is shown again. */
async function showBetter(
  ctx: Ctx,
  ref: VersionRef,
  q: Quality,
  round: string | undefined,
): Promise<string[]> {
  if (q.result !== 'not-passed') return []
  const output = await ctx.outputs.get(ref.sessionId, ref.outputId)
  const last = output && (await finalBefore(ctx, output, ref, round))
  const old = last && (await readQuality(ctx.outputs, { ...ref, versionId: last.id }))
  const compared = q.review?.status === 'reviewed' ? q.review.compared : undefined
  const worse = isBroken(q.items) ? old && !isBroken(old.items) : compared?.better === 'that'
  if (!last || !worse) return []
  await ctx.outputs.makeCurrent(ref.sessionId, ref.outputId, last.id)
  return [`${last.id} is the better of the two and is the current version again. Show that one.`]
}

/**
 * The gate, then the review. What was already done before a restart is not done again. Counts a failure for the fix
 * round once, and shows the better version.
 */
export async function finishVersion(
  host: CreativeHost,
  ctx: Ctx,
  ref: VersionRef,
  round?: string,
): Promise<{ quality: Quality; notes: string[] }> {
  const gate = (await readQuality(ctx.outputs, ref)) ?? (await checkVersion(host, ctx, ref))
  const quality = withReview(gate, await reviewVersion(host, ctx, ref, gate, round))
  return { quality, notes: await showBetter(ctx, ref, quality, round) }
}

/** Notes that these finals still need their review, so a restart finishes them. */
async function begin(ctx: JobRunContext, sessionId: string, handles: JobResult['handles']) {
  for (const h of handles) {
    const ref = { sessionId, ...h }
    if (await readReview(ctx.outputs, ref)) continue
    await saveReview(ctx.outputs, ref, { status: 'waiting', for: 'turn' }).catch(() => undefined)
    const output = await ctx.outputs.get(sessionId, h.outputId)
    const made = output?.versions.find((v) => v.id === h.versionId)
    await stampPages(ctx.sessionDir, made?.source ?? [], h)
  }
}

/** The user stopped the work: what was not reviewed yet stays so, also after the next start. */
async function giveUp(ctx: Pick<Ctx, 'outputs'>, refs: readonly VersionRef[]): Promise<void> {
  for (const ref of refs)
    if ((await readReview(ctx.outputs, ref))?.status === 'waiting')
      await saveReview(ctx.outputs, ref, { status: 'none', why: 'You stopped the work.' })
}

/** Runs the work on these finals; a stop by the user is remembered. */
export const untilStopped = <T>(
  ctx: Pick<Ctx, 'outputs' | 'signal'>,
  refs: readonly VersionRef[],
  work: () => Promise<T>,
): Promise<T> =>
  work().catch(async (e: unknown) => {
    if (wasStopped(ctx.signal)) await giveUp(ctx, refs).catch(() => undefined)
    throw e
  })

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
  round: string,
): Promise<JobResult> {
  const lines: string[] = []
  const refs = done.handles.map((h) => ({ sessionId, ...h }))
  await begin(ctx, sessionId, done.handles)
  const failed = await untilStopped(ctx, refs, async () => {
    let any = false
    for (const ref of refs) {
      const { quality, notes } = await finishVersion(host, ctx, ref, round)
      any ||= quality.result === 'not-passed'
      lines.push(report(quality, refs.length > 1), ...notes)
    }
    return any
  })
  if (failed) {
    const n = await noteFailedFinal(ctx.sessionDir, round)
    lines.unshift(
      n < MAX_FAILED_FINALS ? 'Fix what failed and render the final once more.' : SHOW_USER,
    )
  }
  return { ...done, summary: [done.summary, ...lines].join('\n').slice(0, 2000) }
}
