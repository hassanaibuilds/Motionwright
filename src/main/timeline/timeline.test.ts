import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { Timeline } from '@shared/timeline'
import { fakeOutputs } from '../verify/testing/fake-outputs'
import { applyTimeline, TimelineError } from './apply'
import { pickMoments } from './moments'
import { timePage } from './page'
import { findMoment } from './phrases'
import { partTimes, resolveTimeline } from './resolve'

/** A voice that says `text`, every word `pace` seconds long. */
const say = (text: string, pace: number) => {
  const words = text.split(' ').map((w, i) => ({ text: w, start: i * pace, end: (i + 1) * pace }))
  return { seconds: words.length * pace, words, estimated: false }
}
const SCRIPT = 'Most teams waste hours. Motionwright saves hours, and teams love it.'
const film = Timeline.parse({
  scenes: [
    { id: 'hook', start: 0 },
    { id: 'answer', start: { phrase: 'Motionwright saves' } },
  ],
  events: [
    { id: 'logo', scene: 'answer', kind: 'reveal', at: { phrase: 'motionwright' } },
    {
      id: 'cut',
      scene: 'answer',
      kind: 'transition',
      at: { phrase: 'hours', nth: 1, edge: 'end' },
    },
  ],
})

describe('phrases (spec 068)', () => {
  const at = (phrase: string, more = {}) =>
    findMoment({ phrase, edge: 'start', offset: 0, ...more }, say(SCRIPT, 0.5).words)

  it('finds words without case and punctuation, also in other scripts', () => {
    expect(at('SAVES HOURS')).toEqual({ ok: true, seconds: 2.5 })
    expect(at('love it', { edge: 'end', offset: 0.2 })).toEqual({ ok: true, seconds: 5.7 })
    const urdu = say('یہ ویڈیو، بہت اچھی ہے۔', 1).words
    expect(findMoment({ phrase: 'بہت اچھی', edge: 'start', offset: 0 }, urdu)).toMatchObject({
      seconds: 2,
    })
  })

  it('never guesses a missing or repeated phrase', () => {
    expect(at('profit')).toEqual({ ok: false, problem: 'The voice never says "profit".' })
    expect(at('hours')).toMatchObject({ problem: expect.stringMatching(/2 times.*1\.5 s, 3\.0 s/) })
    expect(at('hours', { nth: 2 })).toMatchObject({ seconds: 3 })
    expect(at('hours', { nth: 3 })).toMatchObject({ ok: false })
  })
})

describe('timeline (spec 068)', () => {
  it('test 10: a new, slower voice moves every phrase with its word', () => {
    for (const pace of [0.3, 0.55]) {
      const r = resolveTimeline(film, say(SCRIPT, pace))
      if (!r.ok) throw new Error(r.problems.join())
      expect(r.times.events[0]?.at).toBeCloseTo(4 * pace, 3)
      expect(r.times.scenes[0]?.end).toBeCloseTo(4 * pace, 3)
      expect(r.times.seconds).toBeCloseTo(11 * pace, 3)
    }
  })

  it('lists every problem at once', () => {
    const bad = Timeline.parse({
      seconds: 5,
      scenes: [{ id: 'a', start: 4, end: 3 }],
      events: [
        { id: 'x', scene: 'b', kind: 'reveal', at: 9 },
        { id: 'x', scene: 'a', kind: 'reveal', at: { phrase: 'no voice' } },
      ],
    })
    const r = resolveTimeline(bad, undefined)
    expect(r.ok ? [] : r.problems).toHaveLength(5)
  })

  it('gives each part its own time from 0', () => {
    const t = Timeline.parse({
      seconds: 20,
      scenes: [
        { id: 'a', start: 0 },
        { id: 'b', start: 12 },
      ],
      events: [{ id: 'e', scene: 'b', kind: 'reveal', at: 13 }],
      parts: [
        { segment: 1, start: 0, end: 10 },
        { segment: 2, start: 10, end: 20 },
      ],
    })
    const r = resolveTimeline(t, undefined)
    const two = r.ok ? partTimes(r.times, 2) : undefined
    expect(two).toMatchObject({
      seconds: 10,
      scenes: [
        { id: 'a', start: 0, end: 2 },
        { id: 'b', start: 2, end: 10 },
      ],
      events: [{ id: 'e', at: 3 }],
    })
    expect(r.ok && partTimes(r.times, 3)).toBeUndefined()
  })

  it('writes the times into the page and names unknown scenes', () => {
    const r = resolveTimeline(film, say(SCRIPT, 0.5))
    if (!r.ok) throw new Error()
    const page = `<div data-composition-id="main" data-duration="1"><h1 class="clip" data-scene="answer" data-start="9">a > b</h1><img data-scene="hook"/></div>`
    expect(timePage(page, r.times).html).toBe(
      `<div data-composition-id="main" data-duration="5.5"><h1 class="clip" data-scene="answer" data-start="2" data-duration="3.5">a > b</h1><img data-scene="hook" data-start="0" data-duration="2"/></div>`,
    )
    expect(timePage('<p data-scene="nope">', r.times).problems).toHaveLength(1)
  })

  it('reads the voice, and an older video without a timeline stays as it is', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mw-timeline-'))
    const outputs = fakeOutputs(join(root, 'out'))
    const voice = say(SCRIPT, 0.4)
    const o = await outputs.create({
      sessionId: crypto.randomUUID(),
      kind: 'audio',
      title: 'Voice',
      files: ['/x/voiceover.wav', '/x/timings.json'],
    })
    const rel = o.versions[0]?.files.find((f) => f.endsWith('timings.json')) ?? ''
    const file = outputs.absolutePath(o.sessionId, o.id, rel)
    await mkdir(join(file, '..'), { recursive: true })
    await writeFile(file, JSON.stringify({ ...voice, sentences: [], precision: 'sentence' }))
    const where = { root, dir: root, sessionId: o.sessionId, outputs }
    await writeFile(join(root, 'index.html'), '<div data-composition-id="main">')
    expect(await applyTimeline(where)).toBeUndefined()
    const full = { ...film, voice: { outputId: o.id, versionId: 'v1' } }
    await writeFile(join(root, 'TIMELINE.json'), JSON.stringify(full))
    expect(await applyTimeline(where)).toMatchObject({ estimated: true, seconds: 4.4 })
    expect(await readFile(join(root, 'index.html'), 'utf8')).toContain('data-duration="4.4"')
    expect(await readFile(join(root, 'timeline.js'), 'utf8')).toContain('"id":"logo"')
    await writeFile(join(root, 'TIMELINE.json'), '{')
    await expect(applyTimeline(where)).rejects.toThrow(TimelineError)
  })
})

describe('moments (spec 068)', () => {
  const r = resolveTimeline(film, say(SCRIPT, 1))
  if (!r.ok) throw new Error()

  it('shows exactly the moments where something happens', () => {
    expect(pickMoments(r.times)).toEqual({
      shown: [
        { seconds: 0, label: 'first frame' },
        { seconds: 0.3, label: 'scene hook' },
        { seconds: 3.75, label: 'before cut' },
        { seconds: 4.1, label: 'during cut' },
        { seconds: 4.3, label: 'logo is there' },
        { seconds: 10.95, label: 'last frame' },
      ],
      left: [],
    })
  })

  it('names what does not fit', () => {
    const { shown, left } = pickMoments(r.times, 4)
    expect(shown).toHaveLength(4)
    expect(left.map((m) => m.label)).toEqual(['scene hook', 'before cut'])
  })

  it('refuses parts that leave a gap or run backwards, and keeps an event at the very end', () => {
    const made = (parts: unknown[]) =>
      resolveTimeline(
        Timeline.parse({
          seconds: 40,
          scenes: [{ id: 'all', start: 0 }],
          events: [{ id: 'bye', scene: 'all', kind: 'sound', at: 40 }],
          parts,
        }),
        undefined,
      )
    const gap = made([
      { segment: 1, start: 0, end: 20 },
      { segment: 2, start: 22, end: 40 },
    ])
    expect(gap).toMatchObject({ ok: false, problems: [expect.stringContaining('start at 20 s')] })
    expect(made([{ segment: 1, start: 40, end: 0 }])).toMatchObject({ ok: false })
    const good = made([
      { segment: 1, start: 0, end: 20 },
      { segment: 2, start: 20, end: 40 },
    ])
    if (!good.ok) throw new Error(good.problems.join())
    expect(partTimes(good.times, 2)?.events).toMatchObject([{ id: 'bye', at: 20 }])
    expect(partTimes(good.times, 1)?.events).toEqual([])
  })
})
