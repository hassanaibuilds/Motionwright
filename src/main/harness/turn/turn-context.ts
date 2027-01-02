import { realpath } from 'node:fs/promises'
import { TERMINAL_JOB_STATUSES } from '@shared/jobs'
import type { Job } from '@shared/jobs'
import type { Session } from '@shared/sessions'
import { recentVideos } from '../../project/history'
import { projectDir } from '../../project/paths'
import { readRecord } from '../../project/record'
import { buildSystemPrompt, sessionSystemPrompt } from '../prompt/system-prompt'
import { bearingsParts, joinParts } from './bearings'
import type { BearingsPart } from './bearings'
import type { TurnDeps } from './types'

type ContextDeps = Pick<
  TurnDeps,
  'sessionDir' | 'catalog' | 'brandSummary' | 'jobs' | 'memoryIndex' | 'now'
>

const knownJobs = async (deps: Pick<TurnDeps, 'jobs'>, ids: readonly string[]): Promise<Job[]> =>
  (await Promise.all(ids.map((id) => deps.jobs.get(id)))).filter((j): j is Job => j !== undefined)

/** Waited-on jobs not known to have ended (an unknown id counts as pending). */
export const pendingWaits = async (
  deps: Pick<TurnDeps, 'jobs'>,
  session: Session,
): Promise<number> => {
  const ids = session.state.waitingOn
  const ended = (await knownJobs(deps, ids)).filter((j) => TERMINAL_JOB_STATUSES.includes(j.status))
  return ids.length - ended.length
}

/** The folder behind any link: Claude Code checks its file tools against the real path only (spec 102). */
const realFolder = (dir: string): Promise<string> => realpath(dir).catch(() => dir)

/**
 * What every turn sends besides the prompt (spec 047 AC-12..AC-16): the session's pinned system prompt and
 * bearings rebuilt from the project record, the fresh `session.json`, the applied brand kit and the jobs it
 * waits on. `notices` are lines about the project files the agent should know first.
 */
export async function turnContext(
  deps: ContextDeps,
  session: Session,
  notices: readonly string[] = [],
): Promise<{ systemPrompt: string; parts: BearingsPart[]; bearings: string }> {
  const systemPrompt = await sessionSystemPrompt(deps.sessionDir(session.id), () =>
    buildSystemPrompt(deps.catalog.packLines(), session.profile),
  )
  const kitId = session.state.brandKitId
  const brandKit = kitId ? await deps.brandSummary(kitId).catch(() => undefined) : undefined
  const waitingJobs = await knownJobs(deps, session.state.waitingOn)
  const memory = await deps.memoryIndex?.(session).catch(() => undefined)
  const record = await readRecord(deps.sessionDir(session.id))
  const parts = bearingsParts({
    state: session.state,
    record,
    notices: [...notices, ...record.problems],
    recentVideos: await recentVideos(deps.sessionDir(session.id)),
    brandKit,
    waitingJobs,
    memory,
    folder: await realFolder(projectDir(deps.sessionDir(session.id))),
    today: new Date(deps.now()).toLocaleDateString('en-CA'),
  })
  return { systemPrompt, parts, bearings: joinParts(parts) }
}
