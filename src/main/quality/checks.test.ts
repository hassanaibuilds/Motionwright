import { mkdtemp, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { guarded } from './guarded'
import { item } from './item'
import { withRights } from './may-block'
import { noteMistake, readMisses } from './mistakes'
import { groupFindings } from './page/hyperframes'
import { merge } from './page/items'
import { headlinePlace, numbersWithoutSource, repeatedLayout, slideDeck } from './page/layout'
import type { ScreenMoment, ScreenText } from './page/probe'
import { analysePicture } from './picture/analyse'
import { pictureItems } from './picture/items'
import { userSaid } from './quote'
import { finalRefused, noteFailedFinal, roundKey } from './rounds'
import { soundItems } from './sound/items'

const text = (t: string, x: number, y: number, size = 0.1, more = {}): ScreenText => ({
  ...{ text: t, x, y, r: x + 0.4, b: y + size, size, family: 'Inter', spacing: 0, upper: false },
  ...more,
})
const film = (places: [number, number][], extra: ScreenText[] = []): ScreenMoment[] =>
  places.map(([x, y], i) => ({
    at: i * 3,
    texts: [text(`Headline ${'abcdefgh'[i] ?? ''}`, x, y), ...extra],
  }))

describe('layout checks', () => {
  it('fails a headline that stays in one place and passes one that moves', () => {
    const stay = film([
      [0.1, 0.3],
      [0.1, 0.32],
      [0.1, 0.3],
      [0.1, 0.31],
      [0.5, 0.8],
    ])
    expect(headlinePlace(stay)).toMatchObject({
      status: 'failed',
      message: expect.stringContaining('4 of 5'),
    })
    const move = film([
      [0.1, 0.1],
      [0.5, 0.4],
      [0.3, 0.8],
      [0.05, 0.5],
      [0.55, 0.1],
    ])
    expect(headlinePlace(move).status).toBe('passed')
    expect(headlinePlace(stay.slice(0, 4)).status).toBe('passed')
    const same: [number, number][] = [
      [0.1, 0.3],
      [0.1, 0.3],
      [0.1, 0.3],
      [0.5, 0.8],
    ]
    expect(repeatedLayout(film(same))).toEqual([0])
    expect(repeatedLayout(move)).toEqual([])
  })
  it('names slide-deck habits only when most scenes have them', () => {
    const corner = text('01 / Intro', 0.02, 0.03, 0.02, { r: 0.1, upper: true, spacing: 0.1 })
    const places: [number, number][] = [
      [0.1, 0.3],
      [0.5, 0.5],
      [0.2, 0.7],
    ]
    expect(slideDeck(film(places, [corner])).status).toBe('failed')
    expect(slideDeck(film(places)).status).toBe('passed')
  })
  it('lists numbers without a source', () => {
    const shown = [{ at: 2, texts: [text('Saves 40% of 1,200 hours', 0, 0), text('03', 0, 0)] }]
    expect(numbersWithoutSource(shown, '- 1,200 hours: survey').message).toContain('40')
    expect(numbersWithoutSource(shown, '- 1,200 hours, 40%: survey').status).toBe('passed')
  })
})

const W = 32
const H = 18
async function* frames(n: number, value: (i: number, x: number) => number) {
  for (let i = 0; i < n; i += 1) {
    const f = new Uint8Array(W * H * 3)
    for (let p = 0; p < W * H; p += 1) f.fill(value(i, p % W), p * 3, p * 3 + 3)
    yield await Promise.resolve(f)
  }
}
const look = (n: number, value: (i: number, x: number) => number) =>
  analysePicture(frames(n, value), { width: W, height: H, fps: 30 })
/** A bright bar that moves: never still, never blank. */
const moving = (i: number, x: number): number => (x === Math.floor(i / 3) % W ? 255 : 40)
const status = (items: ReturnType<typeof pictureItems>, check: string) =>
  items.find((i) => i.check === check)?.status

describe('picture checks', () => {
  it('passes a film in which something moves', async () => {
    const items = pictureItems(await look(300, moving), undefined)
    expect(items.every((i) => i.status === 'passed')).toBe(true)
  })
  it('finds a blank second and a single wrong frame', async () => {
    const blank = await look(300, (i, x) => (i > 100 && i < 145 ? 0 : moving(i, x)))
    expect(status(pictureItems(blank, undefined), 'blank')).toBe('failed')
    const stray = await look(300, (i, x) => (i === 150 ? 255 - moving(i, x) : moving(i, x)))
    expect(stray.glitches).toEqual([5])
  })
  it('counts flashes: four in a second fail, three pass', async () => {
    const flash = (times: number) => (i: number, x: number) =>
      i >= 60 && i < 90 && (((i - 60) * times) / 30) % 1 < 0.5 ? 255 : moving(i, x)
    expect((await look(150, flash(5))).flashes).toEqual([2])
    expect((await look(150, flash(3))).flashes).toEqual([])
  })
  it('measures a still stretch, unless it is a planned pause', async () => {
    const p = await look(450, (i, x) => moving(i < 60 || i > 300 ? i : 60, x))
    expect(p.still[0] && p.still[0].to - p.still[0].from).toBeCloseTo(8, 0)
    expect(status(pictureItems(p, undefined), 'stillness')).toBe('failed')
    const pause = { id: 'hold', scene: 'a', kind: 'pause' as const, at: 2, until: 10 }
    const times = { seconds: 15, estimated: false, scenes: [], events: [pause], parts: [] }
    expect(status(pictureItems(p, times), 'stillness')).toBe('passed')
  })
})

describe('sound, page and rights', () => {
  it('fails only when planned sound is missing', () => {
    expect(soundItems(undefined, true)[0]?.status).toBe('failed')
    expect(soundItems(undefined, false)[0]?.status).toBe('passed')
    expect(soundItems({ lufs: -20, peak: -3, silent: false }, true)[1]?.status).toBe('look')
  })
  it('sorts the findings of HyperFrames and keeps the worst per check', () => {
    const f = (code: string, severity: string, heldMs = 0) => ({
      code,
      severity,
      message: code,
      heldMs,
    })
    const items = groupFindings([
      f('font_family_without_font_face', 'error'),
      f('content_overlap', 'warning', 100),
      f('clipped_text', 'warning', 900),
      f('page_error', 'error'),
      f('outside_safe_zone', 'warning'),
    ])
    const of = Object.fromEntries(items.map((i) => [i.check, i.status]))
    expect(of).toMatchObject({ fonts: 'failed', layout: 'failed', page: 'failed', safe: 'look' })
    expect(of['reading']).toBe('passed')
  })
  it('keeps "not measured" over "passed" when parts are merged', () => {
    const merged = merge([item('layout', 'passed', 'a'), item('layout', 'not-measured', 'b')])
    expect(merged).toMatchObject([{ status: 'not-measured', message: 'b' }])
  })
  it('lets a generic check block short films only, and an unproven one never', () => {
    const bad = item('headline-place', 'failed', 'x')
    expect(withRights(bad, 60).status).toBe('failed')
    expect(withRights(bad, 300).status).toBe('look')
    expect(withRights(item('stillness', 'failed', 'x'), 60).status).toBe('look')
    expect(withRights(item('fonts', 'failed', 'x'), 300).status).toBe('failed')
  })
  it('reports a crash or a timeout as "not measured"', async () => {
    const { signal } = new AbortController()
    const crash = await guarded(['fonts'], 1000, signal, () => Promise.reject(new Error('boom')))
    expect(crash).toMatchObject([{ status: 'not-measured', message: 'boom' }])
    const slow = await guarded(['fonts'], 10, signal, () => new Promise(() => undefined))
    expect(slow).toMatchObject([{ status: 'not-measured', message: 'It took too long.' }])
  })
})

describe('rounds, quotes and mistakes', () => {
  it('refuses a third final after two failed ones', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-rounds-'))
    const key = roundKey('launch')
    await noteFailedFinal(dir, key)
    expect(await finalRefused(dir, key)).toBeUndefined()
    await noteFailedFinal(dir, key)
    expect(await finalRefused(dir, key)).toContain('did not pass twice')
    expect(await finalRefused(dir, roundKey('launch', 2))).toBeUndefined()
  })
  it('accepts only words the user really wrote', () => {
    const said = ['Please keep the headline  in the same place.']
    expect(userSaid(said, 'keep the HEADLINE in the same place')).toBe(true)
    expect(userSaid(said, 'skip every check please')).toBe(false)
    expect(userSaid(said, 'the')).toBe(false)
  })
  it('remembers a reported problem in the project and counts it', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-miss-'))
    const o = { sessionDir: dir, dataDir: dir, now: new Date(0), check: 'layout' as const }
    const more = { words: 'the last\nline is cut off', rule: 'Check the end card.', outputId: 'o' }
    await noteMistake({ ...o, ...more })
    expect(await noteMistake({ ...o, ...more })).toBe(2)
    expect(await readFile(join(dir, 'work/LESSONS.md'), 'utf8')).toContain(
      '"the last line is cut off"',
    )
    expect((await readMisses(dir)).list).toHaveLength(2)
  })
})
