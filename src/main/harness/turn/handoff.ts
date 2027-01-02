import type { ChatBlock } from '@shared/chat-blocks'
import { TERMINAL_JOB_STATUSES } from '@shared/jobs'
import type { Session } from '@shared/sessions'
import type { ModelImage } from '../../engine/port'
import { escapeTags } from '../../security/escape-tags'
import { jobEntry } from './background-result'
import type { Batch } from './batch-prompt'
import { handoffText } from './handoff-text'
import { lastDirectorTurn } from './helper-rules'
import type { TurnDeps } from './types'

/**
 * Tokens of engine memory above which a chat starts fresh (spec 101). Every model call reads the whole memory
 * again. A new start is about 15,000, and the agent then reads the files it works on again: measured, a limit
 * of 30,000 cost as much as it saved.
 */
export const FRESH_START_ABOVE = 45_000
/** After a break the engine's cache is gone and the whole memory is paid in full, so a fresh start pays sooner. */
export const FRESH_START_AFTER_BREAK = 25_000
const BREAK_MS = 60 * 60_000
const PICTURES_MAX = 5
const MENTIONS_MAX = 10
const JOBS_MAX = 8

export type Handoff = { transcript: string; prompt: string; images: ModelImage[] }

type HandoffDeps = Pick<TurnDeps, 'catalog' | 'jobs' | 'resolveInput' | 'now'>

/**
 * Whether the next turn starts a new engine session. Only after a turn that ended well (`engineContext` is
 * saved by those alone), and never while the user interrupts or retries: then the engine's own memory of the
 * unfinished step matters.
 */
const wantsFreshStart = (session: Session, batch: Batch, idle: number): boolean =>
  session.engineSessionId !== undefined &&
  (session.engineContext ?? 0) > (idle > BREAK_MS ? FRESH_START_AFTER_BREAK : FRESH_START_ABOVE) &&
  !batch.retry &&
  !batch.items.some((i) => i.mode === 'interrupt')

const tag = (name: string, body: string): string => `<${name}>\n${body}\n</${name}>`

/** The guides of the packs whose tools are loaded: they came with `tools_load` and would be gone. */
function guides(deps: HandoffDeps, session: Session): string[] {
  const loaded = new Set(session.state.loadedTools)
  const packs = deps.catalog.manifests().flatMap((m) => (loaded.has(m.name) ? [m.pack] : []))
  const texts = [...new Set(packs)].flatMap((p) => {
    const skill = deps.catalog.skillFor(p)
    return skill ? [`## Guide: ${p}\n${skill}`] : []
  })
  return texts.length ? [tag('tool_guides', texts.join('\n\n'))] : []
}

/** Results of the newest finished jobs: the handles of renders and voiceovers, as the app reported them. */
async function finishedJobs(deps: HandoffDeps, before: readonly ChatBlock[]): Promise<string[]> {
  const ids = [...new Set(before.flatMap((b) => (b.type === 'job' ? [b.jobId] : [])))]
  const jobs = (await Promise.all(ids.slice(-JOBS_MAX).map((id) => deps.jobs.get(id)))).flatMap(
    (j) => (j && TERMINAL_JOB_STATUSES.includes(j.status) ? [jobEntry(j)] : []),
  )
  return jobs.length ? [tag('earlier_jobs', jobs.join('\n'))] : []
}

/** Pictures and library items the user added earlier, resolved again. */
async function earlierInput(
  deps: HandoffDeps,
  session: Session,
  before: readonly ChatBlock[],
): Promise<{ text: string[]; images: ModelImage[] }> {
  const said = before.flatMap((b) => (b.type === 'text' && b.role === 'user' ? [b] : []))
  const imageIds = [...new Set(said.flatMap((b) => b.attachments ?? []).map((a) => a.id))]
  const mentions = [
    ...new Map(said.flatMap((b) => b.mentions ?? []).map((m) => [m.id, m])).values(),
  ]
  if (!imageIds.length && !mentions.length) return { text: [], images: [] }
  const images = imageIds.length
    ? (
        await deps.resolveInput(session.id, {
          text: '',
          imageIds: imageIds.slice(-PICTURES_MAX),
        })
      ).images
    : []
  // One by one: an item the user removed from the library must not hide the others.
  const items = await Promise.all(
    mentions.slice(-MENTIONS_MAX).map((m) =>
      deps.resolveInput(session.id, { text: '', mentions: [m] }).then(
        (r) => r.text.trim(),
        () => `@${escapeTags(m.name)} is no longer in the library.`,
      ),
    ),
  )
  const older = imageIds.length - images.length
  const text = [
    'Added by the user in earlier messages.',
    ...(images.length
      ? [
          `The last ${String(images.length)} picture(s) of this message are those, oldest first.`,
          ...(older > 0 ? [`${String(older)} older picture(s) are not here.`] : []),
        ]
      : []),
    ...items,
  ]
  return { text: [tag('earlier_input', text.join('\n'))], images }
}

/**
 * What a fresh start needs besides the bearings (spec 101): the short chat, the guides of the loaded packs,
 * finished jobs and what the user attached. Undefined when the turn goes on as usual, also when any part cannot be built: then the chat goes on in
 * its long session, so a fresh start never loses something silently.
 */
export async function handoffFor(
  deps: HandoffDeps,
  session: Session,
  batch: Batch,
  before: readonly ChatBlock[],
): Promise<Handoff | undefined> {
  const lastTurn = lastDirectorTurn(before) ?? deps.now()
  if (!wantsFreshStart(session, batch, deps.now() - lastTurn)) return undefined
  try {
    const input = await earlierInput(deps, session, before)
    const jobs = await finishedJobs(deps, before)
    return {
      transcript: handoffText(before),
      prompt: [...guides(deps, session), ...jobs, ...input.text].join('\n\n'),
      images: input.images,
    }
  } catch {
    return undefined
  }
}
