import { z } from 'zod'
import { VersionId } from '@shared/outputs'
import type { Job } from '@shared/jobs'
import { defineRunner } from '../tools/types'
import type { JobRunner, JobSpec } from '../tools/types'
import type { OutputStore } from '../harness/ports'
import type { CreativeHost } from '../verify/host'
import { finishVersion, untilStopped } from '../review/finish'
import { readReview } from '../review/store'
import { brollRound, noteFailedFinal } from './rounds'
import { report } from './report'
import type { VersionRef } from './store'

export const RECHECK_KIND = 'video.gate'
const Payload = z.strictObject({ sessionId: z.uuid(), outputId: z.uuid(), versionId: VersionId })

/** `<name>` of `work/video/<name>/…`: the video's key for its fix round. */
const nameIn = (source: readonly string[] | undefined): string | undefined =>
  /^work\/video\/([^/]+)\//.exec(source?.[0] ?? '')?.[1]

/** `video.gate`: the gate and the review alone, for a final that a restart or a usage limit cut off. */
export const createRecheckRunner = (host: CreativeHost): JobRunner =>
  defineRunner({
    kind: RECHECK_KIND,
    lane: 'render',
    resumable: true,
    payload: Payload,
    run: async (p, ctx) => {
      const handles = [{ outputId: p.outputId, versionId: p.versionId }]
      if ((await readReview(ctx.outputs, p))?.status !== 'waiting')
        return { summary: 'This video was already checked.', handles }
      const output = await ctx.outputs.get(p.sessionId, p.outputId)
      const source = output?.versions.find((v) => v.id === p.versionId)?.source
      const round = nameIn(source) ?? brollRound(output?.title ?? '')
      const { quality, notes } = await untilStopped(ctx, [p], () =>
        finishVersion(host, ctx, p, round),
      )
      if (quality.result === 'not-passed') await noteFailedFinal(ctx.sessionDir, round)
      return { summary: [report(quality), ...notes].join('\n').slice(0, 2000), handles }
    },
  })

type Files = Pick<OutputStore, 'list' | 'absolutePath'>

/** A final that began its check and did not finish it: after a restart, or once the usage limit is over. */
async function unfinished(files: Files, ref: VersionRef, now: Date, boot: boolean) {
  const review = await readReview(files, ref)
  if (review?.status !== 'waiting') return false
  return review.for === 'turn' ? boot : !review.until || new Date(review.until) <= now
}

/**
 * Queues the gate for every final that is not finished, so a restart in the middle cannot skip it. Between
 * starts (`boot` false) only reviews that waited for the usage limit are taken up.
 */
export async function checkTheUnchecked(
  outputs: Files,
  enqueue: (spec: JobSpec) => Promise<unknown>,
  o: {
    now?: Date
    boot?: boolean
    /** Jobs that are queued or running now: what they will check is not queued again. */
    jobs?: () => Promise<Job[]>
  } = {},
): Promise<number> {
  const { now = new Date(), boot = true } = o
  const queued = ((await o.jobs?.()) ?? []).flatMap((j) =>
    j.kind === RECHECK_KIND && ['queued', 'running', 'paused'].includes(j.status)
      ? [Payload.safeParse(j.payload).data]
      : [],
  )
  let n = 0
  for (const o of await outputs.list()) {
    if (o.kind !== 'video') continue
    for (const v of o.versions.filter((x) => x.stage === 'final')) {
      const payload = { sessionId: o.sessionId, outputId: o.id, versionId: v.id }
      if (queued.some((q) => q?.outputId === o.id && q.versionId === v.id)) continue
      if (!(await unfinished(outputs, payload, now, boot))) continue
      const label = `Checking ${o.title} (${v.id})`.slice(0, 120)
      // A full queue must not keep the others from being checked; this one is tried again later.
      const ok = await enqueue({
        ...{ sessionId: o.sessionId, lane: 'render', kind: RECHECK_KIND },
        ...{ payload, label, waitedOn: true },
      }).then(
        () => true,
        () => false,
      )
      if (ok) n += 1
    }
  }
  return n
}
