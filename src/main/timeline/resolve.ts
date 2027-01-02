import type { At, Timeline, Times } from '@shared/timeline'
import { findMoment } from './phrases'
import type { SpokenWord } from './phrases'

export type Voice = { seconds: number; words: SpokenWord[]; estimated: boolean }
export type Resolved = { ok: true; times: Times } | { ok: false; problems: string[] }

/** Six decimals, cut: the renderer reads longer numbers differently (R&D Part 20). */
const tidy = (n: number): number => Math.floor(n * 1e6 + 1e-3) / 1e6

/** Longer than a frame: the picture would run ahead of the voice after joining. */
const GAP = 0.05

/** Parts must cover the whole film, one after the other. */
function partProblems(parts: Times['parts'], seconds: number): string[] {
  const problems: string[] = []
  let reached = 0
  for (const p of parts) {
    if (Math.abs(p.start - reached) > GAP)
      problems.push(`Part ${p.segment} must start at ${reached} s, where the one before it ends.`)
    if (p.end <= p.start) problems.push(`Part ${p.segment} ends before it starts.`)
    reached = p.end
  }
  if (parts.length && Math.abs(reached - seconds) > GAP)
    problems.push(`The last part ends at ${reached} s, but the film is ${seconds} s long.`)
  if (new Set(parts.map((p) => p.segment)).size < parts.length)
    problems.push('Two parts have the same segment number.')
  return problems
}

/** Turns every moment of a timeline into seconds, or lists everything that is wrong with it. */
export function resolveTimeline(t: Timeline, voice: Voice | undefined): Resolved {
  const problems: string[] = []
  const moment = (at: At, what: string): number => {
    const found = findMoment(at, voice?.words ?? [])
    if (found.ok) return tidy(found.seconds)
    problems.push(`${what}: ${found.problem}`)
    return Number.NaN
  }
  const seconds = tidy(t.seconds ?? voice?.seconds ?? Number.NaN)
  if (Number.isNaN(seconds)) problems.push('The film has no length: set seconds or a voice.')

  const starts = t.scenes.map((s) => moment(s.start, `Scene ${s.id}`))
  const scenes = t.scenes.map((s, i) => ({
    id: s.id,
    start: starts[i] ?? Number.NaN,
    end: s.end === undefined ? (starts[i + 1] ?? seconds) : moment(s.end, `End of ${s.id}`),
  }))
  for (const s of scenes) {
    if (s.end <= s.start) problems.push(`Scene ${s.id} ends before it starts.`)
    if (s.end > seconds + 0.01) problems.push(`Scene ${s.id} ends after the film (${seconds} s).`)
  }
  const events = t.events.map((e) => ({
    id: e.id,
    scene: e.scene,
    kind: e.kind,
    at: moment(e.at, `Event ${e.id}`),
    ...(e.until === undefined ? {} : { until: moment(e.until, `End of ${e.id}`) }),
  }))
  const names = new Set(scenes.map((s) => s.id))
  for (const e of events) {
    if (!names.has(e.scene)) problems.push(`Event ${e.id} names a scene that is not there.`)
    if (e.at > seconds) problems.push(`Event ${e.id} is after the end of the film.`)
    if (e.until !== undefined && e.until < e.at)
      problems.push(`Event ${e.id} ends before it starts.`)
  }
  for (const list of [scenes, events])
    for (const id of new Set(list.map((x) => x.id)))
      if (list.filter((x) => x.id === id).length > 1) problems.push(`The id ${id} is used twice.`)
  const parts = t.parts.map((p) => ({
    segment: p.segment,
    start: moment(p.start, `Part ${p.segment}`),
    end: moment(p.end, `End of part ${p.segment}`),
  }))
  problems.push(...partProblems(parts, seconds))
  if (problems.length) return { ok: false, problems }
  return {
    ok: true,
    times: { seconds, estimated: voice?.estimated ?? false, scenes, events, parts },
  }
}

/** The stretch one segment shows, with its own time starting at 0. Undefined when the segment has no part. */
export function partTimes(times: Times, segment: number | undefined): Times | undefined {
  if (segment === undefined) return times
  const part = times.parts.find((p) => p.segment === segment)
  if (!part) return undefined
  const isLast = part.end >= times.seconds - GAP
  const local = (n: number): number =>
    tidy(Math.min(part.end, Math.max(part.start, n)) - part.start)
  return {
    ...times,
    seconds: local(part.end),
    parts: [],
    scenes: times.scenes
      .filter((s) => s.end > part.start && s.start < part.end)
      .map((s) => ({ ...s, start: local(s.start), end: local(s.end) })),
    events: times.events
      .filter((e) => (e.until ?? e.at) >= part.start && (e.at < part.end || isLast))
      .map((e) => ({
        ...e,
        at: local(e.at),
        ...(e.until === undefined ? {} : { until: local(e.until) }),
      })),
  }
}
