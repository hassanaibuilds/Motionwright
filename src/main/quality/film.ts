import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import type { Times } from '@shared/timeline'
import type { Output, OutputVersion } from '@shared/outputs'
import { isJoined } from '../verify/version-times'

/** Inside `renders/`, which the agent cannot edit: the page exactly as it was rendered. */
const COPY = join('renders', 'final-page')
const TIMES = 'times.json'
/** Which versions were made from a copy, so a newer copy is never read for an older film. */
const MADE = 'versions.json'
const LEAVE_OUT = new Set(['renders', 'segments', 'batch', '.hyperframes', '.git'])

const Saved = z.custom<Times>((v) => typeof v === 'object' && v !== null && 'scenes' in v)

/** Copies a composition before its final render, so later edits change neither the render nor the checks. */
export async function copyPage(dir: string, times: Times | undefined): Promise<string> {
  const copy = join(dir, COPY)
  await rm(copy, { recursive: true, force: true })
  await mkdir(copy, { recursive: true })
  for (const name of await readdir(dir))
    if (!LEAVE_OUT.has(name))
      await cp(join(dir, name), join(copy, name), { recursive: true, verbatimSymlinks: true })
  await saveTimes(dir, times)
  return copy
}

/** Keeps the times a film was made with next to its page copy. */
export async function saveTimes(dir: string, times: Times | undefined): Promise<void> {
  const copy = join(dir, COPY)
  await mkdir(copy, { recursive: true })
  if (times) await writeFile(join(copy, TIMES), JSON.stringify(times))
  else await rm(join(copy, TIMES), { force: true })
}

const readTimesCopy = async (dir: string): Promise<Times | undefined> => {
  const text = await readFile(join(dir, COPY, TIMES), 'utf8').catch(() => undefined)
  return text ? Saved.parse(JSON.parse(text)) : undefined
}

type Ids = { outputId: string; versionId: string }
const madeFrom = async (copy: string): Promise<string[]> => {
  const text = await readFile(join(copy, MADE), 'utf8').catch(() => '[]')
  return z.array(z.string()).parse(JSON.parse(text))
}
const nameOf = (v: Ids): string => `${v.outputId}/${v.versionId}`

/** Notes on the page copies of a new final that this version was made from them. */
export async function stampPages(
  sessionDir: string,
  source: readonly string[],
  version: Ids,
): Promise<void> {
  for (const s of source.filter((x) => x.endsWith('index.html'))) {
    const copy = join(sessionDir, dirname(s), COPY)
    if (!existsSync(join(copy, 'index.html'))) continue
    const made = await madeFrom(copy)
    await writeFile(join(copy, MADE), JSON.stringify([...new Set([...made, nameOf(version)])]))
  }
}

export type Page = { dir: string; seconds: number; offset: number }
export type Film = {
  output: Output
  version: OutputVersion
  /** The video file. */
  video: string
  /** Its compositions in order, as rendered; none for graphics over footage. */
  pages: Page[]
  times: Times | undefined
  /** Text of FACTS.md; undefined when the project has none. */
  facts: string | undefined
  /** The page or the timeline asks for sound. */
  wantsSound: boolean
}

const secondsIn = (html: string): number =>
  Number(
    /data-composition-id[^>]*?data-duration="([\d.]+)"|data-duration="([\d.]+)"[^>]*?data-composition-id/
      .exec(html)
      ?.slice(1)
      .find(Boolean) ?? 0,
  )

/** Gathers what the gate judges. Everything comes from the version and its page copies. */
export async function readFilm(o: {
  sessionDir: string
  output: Output
  version: OutputVersion
  video: string
}): Promise<Film> {
  const sources = (o.version.source ?? []).filter((s) => s.endsWith('index.html'))
  const joined = isJoined(o.version.source, o.version.note)
  const pages: Page[] = []
  let offset = 0
  let wantsSound = false
  const dirs = sources
    .filter((s) => joined || s === sources[0])
    .map((s) => join(o.sessionDir, dirname(s)))
  for (const dir of dirs) {
    const copy = join(dir, COPY)
    const final = o.version.stage === 'final'
    const made = { outputId: o.output.id, versionId: o.version.id }
    // The page of an older final is gone once a newer one was made: then there is no page to read.
    if (final && !(await madeFrom(copy)).includes(nameOf(made))) continue
    const page = final ? copy : dir
    const html = await readFile(join(page, 'index.html'), 'utf8').catch(() => undefined)
    if (html === undefined) continue
    const meta = await readFile(join(page, 'composition.json'), 'utf8').catch(() => '')
    wantsSound ||= /<audio\b/i.test(html) || /"audio"\s*:/.test(meta)
    const seconds = secondsIn(html)
    pages.push({ dir: page, seconds, offset })
    offset += seconds
  }
  const first = dirs[0]
  const timesDir = first && (joined ? dirname(dirname(first)) : first)
  const times = timesDir && pages.length ? await readTimesCopy(timesDir) : undefined
  wantsSound ||= times?.events.some((e) => e.kind === 'sound') ?? false
  const facts = await readFile(join(o.sessionDir, 'work', 'FACTS.md'), 'utf8').catch(
    () => undefined,
  )
  return { output: o.output, version: o.version, video: o.video, pages, times, facts, wantsSound }
}
