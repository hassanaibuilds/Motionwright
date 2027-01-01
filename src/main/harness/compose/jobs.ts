import { join } from 'node:path'
import { MAX_AUTO_ATTEMPTS } from '@shared/jobs'
import { createJobQueue } from '../../jobs/queue'
import { systemClock } from '../../jobs/clock'
import { readDeviceInfo } from '../../jobs/lanes'
import { createRunnerRegistry } from '../../jobs/registry'
import { createJobStore } from '../../jobs/store'
import type { PackDefinition } from '../../tools/types'
import type { Assets } from './assets'
import type { Core } from './core'
import { jobRecovery } from './job-recovery'
import { createOutputBlocks } from './output-blocks'
import type { HarnessDeps } from './types'

/** The job queue on the packs' runners; every saved change is pushed to the renderer as `jobs:changed`. */
export function composeJobs(
  deps: HarnessDeps,
  core: Core,
  assets: Pick<Assets, 'outputFiles' | 'elements'>,
  packs: readonly PackDefinition[],
) {
  const runners = createRunnerRegistry(packs.flatMap((p) => p.runners ?? []))
  const queue = createJobQueue({
    store: createJobStore(deps.dataDir),
    runners,
    clock: systemClock,
    device: readDeviceInfo,
    dataDir: deps.dataDir,
    sessionDir: (id) => join(deps.dataDir, 'sessions', id),
    outputs: assets.outputFiles,
    elements: assets.elements,
    modulePath: (id) => deps.modules.pathOf(id),
    recovery: jobRecovery(deps, core),
    sessionExists: async (id) => (await core.store.get(id)) !== undefined,
    ...(deps.newId ? { newId: deps.newId } : {}),
  })
  const postOutputs = createOutputBlocks({
    chat: core.chat,
    getOutput: async (sid, oid) => (await assets.outputFiles.get(sid, oid)) ?? undefined,
    // The same test the queue's recovery uses (jobs/recover-resumable.ts).
    resumes: (job) =>
      deps.settings.current().continueAfterBreak &&
      runners.get(job.kind)?.resumable === true &&
      (job.attempt ?? 0) < MAX_AUTO_ATTEMPTS,
  })
  queue.onChange((job) => {
    core.bus.jobChanged(job)
    void postOutputs(job)
  })
  return queue
}
