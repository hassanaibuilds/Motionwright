import type { QualityItem } from '@shared/quality'
import { clockList, item, list } from '../item'
import type { ScreenMoment, ScreenText } from './probe'

/** A headline is at least this share of the frame's height. */
const HEADLINE = 0.04
/** Same column, and the middle of the block at about the same height. */
const SAME_COLUMN = 0.04
const SAME_HEIGHT = 0.12
const SHARE = 0.6
const MIN_SCENES = 5

type Scene = { at: number; headline: ScreenText; texts: ScreenText[] }

/** The largest text, with the other lines and words of the same size joined into one block. */
const headlineOf = (texts: readonly ScreenText[]): ScreenText | undefined => {
  const big = texts.filter((t) => t.size >= HEADLINE && /\p{L}{2}/u.test(t.text))
  const largest = [...big].sort((a, b) => b.size - a.size || a.y - b.y)[0]
  if (!largest) return undefined
  const block = big.filter((t) => t.size >= largest.size * 0.9)
  return {
    ...largest,
    text: block.map((t) => t.text).join(' '),
    x: Math.min(...block.map((t) => t.x)),
    y: Math.min(...block.map((t) => t.y)),
    r: Math.max(...block.map((t) => t.r)),
    b: Math.max(...block.map((t) => t.b)),
  }
}

/** One scene per headline: looks in a row that show the same headline are one scene. */
export function scenesOf(moments: readonly ScreenMoment[]): Scene[] {
  const scenes: Scene[] = []
  for (const m of moments) {
    const headline = headlineOf(m.texts)
    if (!headline || scenes.at(-1)?.headline.text === headline.text) continue
    scenes.push({ at: m.at, headline, texts: m.texts })
  }
  return scenes
}

/** The same headline place in over 60% of 5 or more scenes: the clearest difference in R&D 2.4. */
export function headlinePlace(moments: readonly ScreenMoment[]): QualityItem {
  const scenes = scenesOf(moments)
  if (scenes.length < MIN_SCENES)
    return item('headline-place', 'passed', `Only ${String(scenes.length)} headlines to compare.`)
  const near = (a: ScreenText, b: ScreenText): boolean =>
    Math.abs(a.y + a.b - b.y - b.b) / 2 < SAME_HEIGHT &&
    (Math.abs(a.x - b.x) < SAME_COLUMN || Math.abs(a.x + a.r - b.x - b.r) / 2 < SAME_COLUMN)
  const groups = scenes.map((s) => scenes.filter((o) => near(s.headline, o.headline)))
  const most = groups.sort((a, b) => b.length - a.length)[0] ?? []
  const share = most.length / scenes.length
  const said = `The headline sits in the same place in ${String(most.length)} of ${String(scenes.length)} scenes (${String(Math.round(share * 100))}%).`
  return share > SHARE
    ? item('headline-place', 'failed', said, {
        at: most.map((s) => s.at),
        fix: 'Give scenes their own composition: change size, place and density, or let a picture lead.',
      })
    : item('headline-place', 'passed', said)
}

const occupied = (texts: readonly ScreenText[]): Set<number> => {
  const cells = new Set<number>()
  for (const t of texts)
    for (let y = Math.floor(Math.max(0, t.y) * 12); y < Math.min(1, t.b) * 12; y += 1)
      for (let x = Math.floor(Math.max(0, t.x) * 12); x < Math.min(1, t.r) * 12; x += 1)
        cells.add(y * 12 + x)
  return cells
}
const overlap = (a: Scene, b: Scene): number => {
  const [x, y] = [occupied(a.texts), occupied(b.texts)]
  const both = [...x].filter((c) => y.has(c)).length
  return both / (x.size + y.size - both || 1)
}

/** Three scenes in a row with one layout. */
export function repeatedLayout(moments: readonly ScreenMoment[]): number[] {
  const scenes = scenesOf(moments)
  return scenes.flatMap((s, i) => {
    const [b, c] = [scenes[i + 1], scenes[i + 2]]
    return b && c && overlap(s, b) >= 0.75 && overlap(b, c) >= 0.75 ? [s.at] : []
  })
}

/**
 * Slide-deck habits, adapted from motionmaxxing `scripts/lint.mjs` (Apache-2.0): small labels in corners, small
 * spaced capitals, a small label above every headline. Its rules against chapter numbers and progress bars are
 * left out: those help in courses.
 */
export function slideDeck(moments: readonly ScreenMoment[]): QualityItem {
  const habits: Record<string, number[]> = {}
  const hit = (name: string, at: number): void => {
    const times = (habits[name] ??= [])
    if (times.at(-1) !== at) times.push(at)
  }
  for (const m of moments) {
    const headline = headlineOf(m.texts)
    for (const t of m.texts) {
      if (t.size > 0.04) continue
      const [cx, cy] = [(t.x + t.r) / 2, (t.y + t.b) / 2]
      if ((cx < 0.2 || cx > 0.8) && (cy < 0.14 || cy > 0.86))
        hit('small labels in the corners', m.at)
      if (t.upper && t.spacing >= 0.05) hit('small spaced capitals', m.at)
      const gap = headline ? headline.y - t.b : 1
      if (headline && gap < 0.06 && gap > -0.01 && Math.abs(t.x - headline.x) < 0.02)
        hit('a small label above the headline', m.at)
    }
  }
  const often = Object.entries(habits).filter(([, at]) => at.length > moments.length / 2)
  if (often.length < 2) return item('slide-deck', 'passed', 'No slide-deck habits in most scenes.')
  return item('slide-deck', 'failed', `Looks like slides: ${list(often.map(([n]) => n))}.`, {
    at: often.flatMap(([, at]) => at.slice(0, 2)),
    fix: 'Remove page furniture and let something happen in the picture.',
  })
}

/** Numbers on screen that FACTS.md does not hold. */
export function numbersWithoutSource(
  moments: readonly ScreenMoment[],
  facts: string | undefined,
): QualityItem {
  const known = new Set((facts ?? '').match(/\d[\d.,]*/g)?.map((n) => n.replace(/[.,]+$/, '')))
  const missing = new Map<string, number>()
  for (const m of moments)
    for (const t of m.texts)
      for (const [, n = '', unit] of t.text.matchAll(/(\d[\d.,]*)\s?(%|x\b|k\b|m\b)?/gi)) {
        const plain = n.replace(/[.,]+$/, '')
        // 01, 02 ... count scenes; they are not claims.
        if (
          (plain.length > 1 || unit) &&
          !/^0\d$/.test(plain) &&
          !known.has(plain) &&
          !missing.has(plain)
        )
          missing.set(plain, m.at)
      }
  if (!missing.size) return item('facts', 'passed', 'Every number on screen is in FACTS.md.')
  const at = [...missing.values()]
  return item(
    'facts',
    'look',
    `Not in FACTS.md: ${list([...missing.keys()], 8)} (at ${clockList(at)}).`,
    { at, fix: 'Add the number with its source to FACTS.md, or take it off the screen.' },
  )
}
