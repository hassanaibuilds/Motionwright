import type { Size } from '@shared/design-targets'
import type { CheckStatus, QualityCheckId, QualityItem } from '@shared/quality'
import type { Film } from '../film'
import { guarded } from '../guarded'
import type { GateDeps } from '../gate'
import { clockList, item } from '../item'
import { missingLetters } from './glyphs'
import { hyperframesCheck } from './hyperframes'
import { headlinePlace, numbersWithoutSource, repeatedLayout, slideDeck } from './layout'
import { probePage } from './probe'
import type { ScreenMoment } from './probe'
import { sameTwice } from './redraw'

const CODE: readonly QualityCheckId[] = ['fonts', 'page', 'layout', 'reading', 'safe', 'craft']
const SCREEN: readonly QualityCheckId[] = ['headline-place', 'slide-deck', 'facts', 'rhythm']
const WORST: readonly CheckStatus[] = ['failed', 'not-measured', 'look', 'passed']

/** One line per check from several parts: the worst status wins, and its messages are joined. */
export function merge(items: readonly QualityItem[]): QualityItem[] {
  return [...new Set(items.map((i) => i.check))].map((check) => {
    const mine = items.filter((i) => i.check === check)
    const status = WORST.find((s) => mine.some((i) => i.status === s)) ?? 'passed'
    const worst = mine.filter((i) => i.status === status)
    const fix = worst.find((i) => i.fix)?.fix
    return item(check, status, [...new Set(worst.map((i) => i.message))].join(' '), {
      ...(fix ? { fix } : {}),
      at: worst.flatMap((i) => i.at),
    })
  })
}

function rhythm(moments: readonly ScreenMoment[], empty: boolean | undefined): QualityItem {
  const same = repeatedLayout(moments)
  const said = [
    ...(same.length ? [`Three scenes in a row share one layout, from ${clockList(same)}.`] : []),
    ...(empty ? ['The film opens on an empty frame: choose another thumbnail.'] : []),
  ]
  return said.length
    ? item('rhythm', 'look', said.join(' '), { at: [...(empty ? [0] : []), ...same] })
    : item('rhythm', 'passed', 'Scenes change their layout.')
}

/** The checks that read the film's own pages. Without a page they are "not measured". */
export async function pageItems(
  d: GateDeps,
  film: Film,
  o: { canvas: Size | undefined; empty: boolean | undefined; ms: number },
): Promise<QualityItem[]> {
  const { host, tools, signal } = d
  const canvas = o.canvas ?? {
    width: film.version.width ?? 1920,
    height: film.version.height ?? 1080,
  }
  if (!film.pages.length)
    return [...CODE, 'redraw' as const, ...SCREEN].map((c) =>
      item(c, 'not-measured', 'There is no page to read for this video.'),
    )
  const code: QualityItem[] = []
  for (const p of film.pages) {
    const at = { tools, dir: p.dir, offset: p.offset, seconds: p.seconds }
    const [found, twice] = await Promise.all([
      guarded(CODE, o.ms, signal, (s) => hyperframesCheck(host, { ...at, signal: s })),
      guarded(['redraw'], o.ms, signal, async (s) => [await sameTwice(host, { ...at, signal: s })]),
    ])
    code.push(...found, ...twice)
  }
  const screen = await guarded(SCREEN, o.ms, signal, async (s) => {
    const moments: ScreenMoment[] = []
    for (const p of film.pages) {
      const mine = await probePage(host, { tools, ...p, canvas, signal: s })
      const letters = await missingLetters(p.dir, mine)
      if (letters) code.push(letters)
      moments.push(...mine)
    }
    return [
      headlinePlace(moments),
      slideDeck(moments),
      numbersWithoutSource(moments, film.facts),
      rhythm(moments, o.empty),
    ]
  })
  // The letters are read on the same pass: without it, "fonts" is only half checked.
  const lost = screen.find((i) => i.status === 'not-measured')
  if (lost) code.push(item('fonts', 'not-measured', lost.message))
  return [...merge(code), ...screen]
}
