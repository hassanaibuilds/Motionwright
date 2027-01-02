import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { Times } from '@shared/timeline'
import { pickMoments } from '../timeline/moments'
import type { Moment } from '../timeline/moments'
import { frameTimes, keyframeArgs } from '../verify/contact-sheet'
import { clock, frameLabel } from '../verify/frames'
import type { CreativeHost } from '../verify/host'
import type { Part } from './port'

/** Frames in one review, both versions together (spec 070). */
export const MAX_FRAMES = 40
const FEWEST = 12
const EVERY = 2
/** Longer side in pixels: small text stays readable and a frame costs about 450 tokens. */
const SIDE = 768

/** The film as the reviewer sees it. */
export type Shown = { parts: Part[]; unseen: string[] }

export const frameCount = (seconds: number, max: number): number =>
  Math.min(max, Math.max(FEWEST, Math.ceil(seconds / EVERY)))

/** Draws the moments that matter as small pictures, each after its time. */
export async function showFilm(
  host: CreativeHost,
  o: {
    ffmpeg: string
    video: string
    seconds: number
    width: number
    height: number
    times: Times | undefined
    max: number
    signal: AbortSignal
  },
): Promise<Shown> {
  const n = frameCount(o.seconds, o.max)
  const { shown, left } = o.times
    ? pickMoments(o.times, n)
    : {
        shown: frameTimes(o.seconds, n).map((seconds): Moment => ({ seconds, label: '' })),
        left: [],
      }
  const scale = Math.min(1, SIDE / Math.max(o.width, o.height))
  const width = Math.round((o.width * scale) / 2) * 2
  const dir = await mkdtemp(join(tmpdir(), 'mw-review-'))
  try {
    await mkdir(dir, { recursive: true })
    const parts: Part[] = []
    for (const [i, m] of shown.entries()) {
      const file = join(dir, `${String(i)}.jpg`)
      const args = keyframeArgs(o.video, m.seconds, file, width, !/\.mp4$/i.test(o.video))
      const r = await host.run({ file: o.ffmpeg, args }, { signal: o.signal })
      const base64 = r.code === 0 ? await readFile(file, 'base64').catch(() => '') : ''
      if (!base64) throw new Error(`The frame at ${frameLabel(m)} could not be drawn.`)
      // Only the time: names from the timeline are the director's words, and come later.
      parts.push({ text: clock(m.seconds) }, { image: { mime: 'image/jpeg', base64 } })
    }
    return { parts, unseen: left.map(frameLabel) }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
