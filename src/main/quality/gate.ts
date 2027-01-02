import type { VideoTarget } from '@shared/design-targets'
import { QUALITY_CHECKS, resultOf } from '@shared/quality'
import type { Quality } from '@shared/quality'
import type { CreativeHost } from '../verify/host'
import type { HyperframesTools } from '../verify/modules'
import type { Film } from './film'
import { formatItem, readFormat } from './format'
import { guarded } from './guarded'
import { item } from './item'
import { withRights } from './may-block'
import { pageItems } from './page/items'
import { opensEmpty, pictureItems } from './picture/items'
import { readPicture } from './picture/read'
import { soundItems } from './sound/items'
import { measureLoudness } from './sound/loudness'

export type GateDeps = {
  host: CreativeHost
  tools: HyperframesTools
  signal: AbortSignal
  now: () => Date
}

/** A check that takes longer is "not measured"; long films get more time. */
const allowed = (seconds: number): number => Math.round(120_000 + seconds * 1500)

/** One gate at a time: each already uses a browser and ffmpeg at full speed. */
let last: Promise<unknown> = Promise.resolve()
const alone = <T>(work: () => Promise<T>): Promise<T> => {
  const next = last.then(work, work)
  last = next.catch(() => undefined)
  return next
}

/** Judges one rendered film with every check (spec 069). */
export const judge = (
  d: GateDeps,
  film: Film,
  want: { target: VideoTarget | undefined; final: boolean },
  step: (text: string) => void = () => undefined,
): Promise<Quality> =>
  alone(async () => {
    const { host, tools, signal } = d
    const at = { video: film.video, signal }
    const format = await readFormat(host, { ...at, ffprobe: tools.ffprobe }).catch((e: unknown) =>
      e instanceof Error ? e : new Error(String(e)),
    )
    const broken = format instanceof Error
    const seconds = broken ? (film.version.seconds ?? 60) : format.seconds
    const ms = allowed(seconds)
    let empty: boolean | undefined
    step('Checking the picture')
    const seen = await guarded(
      ['blank', 'flashes', 'stillness', 'still-time'],
      ms,
      signal,
      async (s) => {
        if (broken) throw format
        const p = await readPicture(host, { ...at, ...format, ffmpeg: tools.ffmpeg, signal: s })
        empty = opensEmpty(p)
        return pictureItems(p, film.times)
      },
    )
    step('Checking the sound')
    const heard = await guarded(['sound', 'loudness'], ms, signal, async (s) =>
      soundItems(
        await measureLoudness(host, { ffmpeg: tools.ffmpeg, video: film.video, signal: s }),
        film.wantsSound,
        want.final,
      ),
    )
    step('Checking the page')
    const read = await pageItems(d, film, { canvas: want.target?.canvas, empty, ms })
    const items = [
      broken
        ? item('format', 'failed', format.message)
        : formatItem(format, { ...want, seconds: film.version.seconds }),
      ...seen,
      ...heard,
      ...read,
      item('other-frames', 'not-measured', 'Comparing with the version before comes later.'),
    ].map((i) => withRights(i, seconds))
    const order = Object.keys(QUALITY_CHECKS)
    items.sort((a, b) => order.indexOf(a.check) - order.indexOf(b.check))
    return {
      versionId: film.version.id,
      result: resultOf(items),
      checkedAt: d.now().toISOString(),
      items,
    }
  })
