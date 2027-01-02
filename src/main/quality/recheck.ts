import { z } from 'zod'
import { VersionId } from '@shared/outputs'
import { isBroken } from '@shared/quality'
import { defineRunner } from '../tools/types'
import type { JobRunner, JobSpec } from '../tools/types'
import type { OutputStore } from '../harness/ports'
import type { CreativeHost } from '../verify/host'
import { finishVersion } from '../review/finish'
import { readReview } from '../review/store'
import { noteFailedFinal } from './rounds'
import { report } from './report'
import { readQuality } from './store'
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
      const output = await ctx.outputs.get(p.sessionId, p.outputId)
      const round = nameIn(output?.versions.find((v) => v.id === p.versionId)?.source)
      // What another job finished since this one was queued is not done again.
      const q = await finishVersion(host, ctx, p, round)
      if (q.result === 'not-passed' && round) await noteFailedFinal(ctx.sessionDir, round)
      return {
        summary: report(q).slice(0, 2000),
        handles: [{ outputId: p.outputId, versionId: p.versionId }],
      }
    },
  })

type Files = Pick<OutputStore, 'list' | 'absolutePath'>

/** Has this final still to be checked or reviewed? A waiting review counts once its time has come. */
async function unfinished(files: Files, ref: VersionRef, now: Date, boot: boolean) {
  const q = await readQuality(files, ref)
  if (!q) return boot
  if (isBroken(q.items)) return false
  const review = await readReview(files, ref)
  if (!review) return boot
  return review.status === 'waiting' && (!review.until || new Date(review.until) <= now)
}

/**
 * Queues the gate for every final that is not finished, so a restart in the middle cannot skip it. Between
 * starts (`boot` false) only reviews that waited for the usage limit are taken up.
 */
export async function checkTheUnchecked(
  outputs: Files,
  enqueue: (spec: JobSpec) => Promise<unknown>,
  { now = new Date(), boot = true }: { now?: Date; boot?: boolean } = {},
): Promise<number> {
  let n = 0
  for (const o of await outputs.list()) {
    if (o.kind !== 'video') continue
    for (const v of o.versions.filter((x) => x.stage === 'final')) {
      const payload = { sessionId: o.sessionId, outputId: o.id, versionId: v.id }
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
