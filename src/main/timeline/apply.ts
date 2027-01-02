import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { TIMELINE_FILE, TIMES_FILE, Timeline } from '@shared/timeline'
import type { Times } from '@shared/timeline'
import { OutputHandle } from '@shared/tools/manifest'
import type { OutputStore } from '../harness/ports'
import { VoiceoverTimings } from '../tools/packs/audio/schemas'
import { checkInside } from '../verify/work-write'
import { timePage, timesScript } from './page'
import { partTimes, resolveTimeline } from './resolve'
import type { Voice } from './resolve'

export type TimelineWhere = {
  /** `work/video/<name>` */
  root: string
  /** The composition folder: the root itself or `segments/<n>`. */
  dir: string
  segment?: number | undefined
  sessionId: string
  outputs: Pick<OutputStore, 'get' | 'absolutePath'>
}

/** What is wrong with a timeline, in words the agent can act on. */
export class TimelineError extends Error {
  constructor(problems: readonly string[]) {
    super(`${TIMELINE_FILE} does not fit: ${problems.slice(0, 8).join(' ')}`)
    this.name = 'TimelineError'
  }
}

const readText = (file: string) => readFile(file, 'utf8').catch(() => undefined)

async function readVoice(w: TimelineWhere, handle: OutputHandle): Promise<Voice> {
  const output = await w.outputs.get(w.sessionId, handle.outputId)
  const version = output?.versions.find((v) => v.id === (handle.versionId ?? output.current))
  const rel = version?.files.find((f) => f.endsWith('timings.json'))
  const text = rel && (await readText(w.outputs.absolutePath(w.sessionId, handle.outputId, rel)))
  if (!text) throw new TimelineError([`The voice ${handle.outputId} has no word times.`])
  const t = VoiceoverTimings.parse(JSON.parse(text))
  return { seconds: t.seconds, words: t.words, estimated: t.precision !== 'word' }
}

async function handleOf(w: TimelineWhere, t: Timeline): Promise<OutputHandle | undefined> {
  if (t.voice) return t.voice
  const meta = await readText(join(w.dir, 'composition.json'))
  const parsed = z.object({ audio: OutputHandle.optional() }).safeParse(JSON.parse(meta ?? '{}'))
  return parsed.success ? parsed.data.audio : undefined
}

/** What the agent must know when words have no times of their own. */
export const ESTIMATED =
  'Word times are estimated from the sentences (no transcriber is installed), so check that pictures meet their words.'

/** The times of one composition; undefined when the video has no timeline (older videos). */
export async function readTimes(w: TimelineWhere): Promise<Times | undefined> {
  const text = await readText(join(w.root, TIMELINE_FILE))
  if (text === undefined) return undefined
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    throw new TimelineError(['It is not valid JSON.'])
  }
  const parsed = Timeline.safeParse(raw)
  if (!parsed.success)
    throw new TimelineError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}.`))
  const handle = await handleOf(w, parsed.data)
  const needsVoice = parsed.data.seconds === undefined || text.includes('"phrase"')
  const voice = handle && needsVoice ? await readVoice(w, handle) : undefined
  const all = resolveTimeline(parsed.data, voice)
  if (!all.ok) throw new TimelineError(all.problems)
  const mine = partTimes(all.times, w.segment)
  if (!mine) throw new TimelineError([`There is no part for segment ${String(w.segment)}.`])
  return mine
}

/** Works the times out again and writes them into the page; called before every render and every look. */
export async function applyTimeline(w: TimelineWhere): Promise<Times | undefined> {
  const times = await readTimes(w)
  if (!times) return undefined
  const file = join(w.dir, 'index.html')
  const before = await readFile(file, 'utf8')
  // A link could lead out of the project folder.
  for (const name of ['index.html', TIMES_FILE]) {
    const refused = await checkInside(w.dir, name)
    if (refused) throw new TimelineError([refused])
  }
  const { html, problems } = timePage(before, times)
  if (problems.length) throw new TimelineError(problems)
  if (html !== before) await writeFile(file, html)
  await writeFile(join(w.dir, TIMES_FILE), timesScript(times))
  return times
}
