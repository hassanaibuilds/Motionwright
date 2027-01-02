import type { Job } from '@shared/jobs'
import type { SessionState } from '@shared/sessions'
import type { ProjectRecord } from '../../project/record'
import { escapeTags } from '../../security/escape-tags'

/** Largest text of the app's own part of the bearings (about 1.5k tokens). The record is never cut. */
export const BEARINGS_MAX = 6000
/** Above this the agent asks the user to shorten direction and decisions; they are still sent whole. */
export const RECORD_LONG = 12_000

export type BearingsInput = {
  state: SessionState
  /** Direction and decisions from the project folder (ADR 0034). */
  record: Pick<ProjectRecord, 'direction' | 'decisions'>
  /** What the app noticed about the files since the last turn, one line each. */
  notices?: readonly string[]
  /** Finished videos of other chats, one line each (spec 068). */
  recentVideos?: readonly string[]
  /** Brand kit summary (W5); undefined = no kit attached or the kit is gone. */
  brandKit?: string
  /** Jobs in `state.waitingOn`, as far as the queue still knows them. */
  waitingJobs?: Pick<Job, 'id' | 'label' | 'status'>[]
  /** The date, for schedules and facts; the app's rules are fixed text and hold none (spec 101). */
  today?: string
  /** Full path of the project folder: some file tools ask for full paths. */
  folder?: string
  /** Memory index lines from `memoryIndexText` (already escaped and capped); undefined = no section. */
  memory?: string
}

const SHORTENED = '…(shortened)'

const section = (title: string, lines: readonly string[]): string[] =>
  lines.length > 0 ? [[title, ...lines.map((l) => `- ${l}`)].join('\n')] : []

/** Every part can hold text copied from the web: no tag may survive (security M3). */
const appPart = ({ state, waitingJobs = [] }: BearingsInput, brandKit: string): string =>
  [
    `Brand kit: ${brandKit}`,
    ...(state.plan.length > 0
      ? [
          [
            'Plan:',
            ...state.plan.map((s) => `- [${s.done ? 'x' : ' '}] ${escapeTags(s.title)}`),
          ].join('\n'),
        ]
      : []),
    `Loaded tools: ${state.loadedTools.length > 0 ? state.loadedTools.join(', ') : 'core only'}`,
    ...section(
      'Waiting on jobs:',
      waitingJobs.map((j) => `${escapeTags(j.label)} (${j.status}, ${j.id})`),
    ),
  ].join('\n\n')

/** The app's part within BEARINGS_MAX: a huge brand kit gives way first, then the whole part is cut. */
const cappedAppPart = (input: BearingsInput): string => {
  const kit = input.brandKit === undefined ? 'none' : escapeTags(input.brandKit)
  const text = appPart(input, kit)
  if (text.length <= BEARINGS_MAX) return text
  const keep = Math.max(0, kit.length - (text.length - BEARINGS_MAX) - SHORTENED.length)
  const cut = appPart(input, `${kit.slice(0, keep)}${SHORTENED}`)
  return cut.length <= BEARINGS_MAX
    ? cut
    : `${cut.slice(0, BEARINGS_MAX - SHORTENED.length)}${SHORTENED}`
}

const tooLong = (chars: number): string =>
  `DIRECTION.md and DECISIONS.md are long (${chars} characters). Show the user a shorter version and ask for approval; keep the originals in an archive file. Do not shorten them without approval.`

/**
 * The bearings sent with every turn (ADR 0023, 0034), built from files and `session.json`, never from chat:
 * what the app noticed, `DIRECTION.md` and `DECISIONS.md` **in full at any length**, then the app's part
 * (brand kit, plan, loaded tools, waiting jobs; capped) and the `<memory>` section with its own cap.
 */
export const buildBearings = (input: BearingsInput): string => {
  const { direction, decisions } = input.record
  const chars = direction.length + decisions.length
  const notices = [...(input.notices ?? []), ...(chars > RECORD_LONG ? [tooLong(chars)] : [])]
  return [
    ...(input.today ? [`Today: ${input.today}`] : []),
    ...(input.folder ? [`Project folder: ${input.folder}`] : []),
    ...section('Project notices:', notices.map(escapeTags)),
    `DIRECTION.md:\n${escapeTags(direction.trim()) || '(empty)'}`,
    `DECISIONS.md:\n${escapeTags(decisions.trim()) || '(empty)'}`,
    ...(input.recentVideos?.length
      ? [
          `<recent_videos>\n${input.recentVideos.map((v) => `- ${escapeTags(v)}`).join('\n')}\n</recent_videos>`,
        ]
      : []),
    cappedAppPart(input),
    ...(input.memory ? [`<memory>\n${input.memory}\n</memory>`] : []),
  ].join('\n\n')
}
