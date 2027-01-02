import { z } from 'zod'
import { VersionId } from '@shared/outputs'
import { defineRunner } from '../tools/types'
import type { JobRunner, JobSpec } from '../tools/types'
import type { OutputStore } from '../harness/ports'
import type { CreativeHost } from '../verify/host'
import { checkVersion } from './after-render'
import { report } from './report'
import { readQuality } from './store'

export const RECHECK_KIND = 'video.gate'
const Payload = z.strictObject({ sessionId: z.uuid(), outputId: z.uuid(), versionId: VersionId })

/** `video.gate`: the gate alone, for a final whose check was cut off by a restart. */
export const createRecheckRunner = (host: CreativeHost): JobRunner =>
  defineRunner({
    kind: RECHECK_KIND,
    lane: 'render',
    resumable: true,
    payload: Payload,
    run: async (p, ctx) => ({
      // Another job may have checked it since this one was queued.
      summary: report(
        (await readQuality(ctx.outputs, p)) ?? (await checkVersion(host, ctx, p)),
      ).slice(0, 2000),
      handles: [{ outputId: p.outputId, versionId: p.versionId }],
    }),
  })

/** Queues the gate for every final without a result, so a restart in the middle cannot skip it. */
export async function checkTheUnchecked(
  outputs: Pick<OutputStore, 'list' | 'absolutePath'>,
  enqueue: (spec: JobSpec) => Promise<unknown>,
): Promise<number> {
  let n = 0
  for (const o of await outputs.list()) {
    if (o.kind !== 'video') continue
    for (const v of o.versions.filter((x) => x.stage === 'final')) {
      const payload = { sessionId: o.sessionId, outputId: o.id, versionId: v.id }
      if (await readQuality(outputs, payload)) continue
      const label = `Checking ${o.title} (${v.id})`.slice(0, 120)
      // A full queue must not keep the others from being checked; this one is tried at the next start.
      const ok = await enqueue({
        ...{ sessionId: o.sessionId, lane: 'render', kind: RECHECK_KIND },
        ...{ payload, label, waitedOn: false },
      }).then(
        () => true,
        () => false,
      )
      if (ok) n += 1
    }
  }
  return n
}
