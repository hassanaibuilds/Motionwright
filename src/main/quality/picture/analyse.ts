import { watchFlashes } from './flashes'

export type Stretch = { from: number; to: number }
export type Picture = {
  seconds: number
  /** Nothing moves, longest first. */
  still: Stretch[]
  stillShare: number
  /** One flat colour over the whole frame. */
  blank: Stretch[]
  /** A single frame that does not belong to the frames around it. */
  glitches: number[]
  /** Seconds in which more than 3 flashes happen. */
  flashes: number[]
}

/**
 * The picture counts as still when it changes less than this between two looks, as a mean over all pixels (of
 * 255). Tuned on 14 videos, see docs/research/quality-calibration.md.
 */
const STILL = 0.5
const LOOKS_PER_SECOND = 10
const STILL_MIN = 1
const FLAT = 5
const GLITCH = 24

const luma = (rgb: Uint8Array): Float32Array => {
  const out = new Float32Array(rgb.length / 3)
  for (let i = 0; i < out.length; i += 1)
    out[i] =
      0.299 * (rgb[i * 3] ?? 0) + 0.587 * (rgb[i * 3 + 1] ?? 0) + 0.114 * (rgb[i * 3 + 2] ?? 0)
  return out
}
const distance = (a: Float32Array, b: Float32Array): number => {
  let sum = 0
  for (let i = 0; i < a.length; i += 1) sum += Math.abs((a[i] ?? 0) - (b[i] ?? 0))
  return sum / a.length
}
const isFlat = (a: Float32Array): boolean => {
  let low = 255
  let high = 0
  for (const v of a) {
    low = Math.min(low, v)
    high = Math.max(high, v)
  }
  return high - low < FLAT
}

/** Collects stretches of time in which something stays true. */
const stretches = (min: number) => {
  const found: Stretch[] = []
  let open: Stretch | undefined
  const close = (): void => {
    if (open && open.to - open.from >= min) found.push(open)
    open = undefined
  }
  return {
    add: (yes: boolean, from: number, to: number): void => {
      if (!yes) return close()
      open = open ? { from: open.from, to } : { from, to }
    },
    done: (): Stretch[] => {
      close()
      return found
    },
  }
}

/** Reads a film as small frames, in order, and says what stands still, is blank, glitches or flashes. */
export async function analysePicture(
  frames: AsyncIterable<Uint8Array>,
  o: { width: number; height: number; fps: number },
): Promise<Picture> {
  const flashes = watchFlashes(o.width, o.height)
  const still = stretches(STILL_MIN)
  const blank = stretches(0)
  const glitches: number[] = []
  const back: Float32Array[] = []
  let seen: { grey: Float32Array; at: number } | undefined
  let n = 0
  let stillTime = 0
  for await (const rgb of frames) {
    const now = n / o.fps
    const grey = luma(rgb)
    flashes.frame(rgb, now)
    blank.add(isFlat(grey), now, now + 1 / o.fps)
    if (!seen || now - seen.at >= 1 / LOOKS_PER_SECOND - 0.001) {
      const quiet = seen !== undefined && distance(grey, seen.grey) < STILL
      if (quiet) stillTime += now - (seen?.at ?? now)
      still.add(quiet, seen?.at ?? now, now)
      seen = { grey, at: now }
    }
    const [before, middle] = back.slice(-2)
    if (before && middle) {
      const jump = Math.min(distance(before, middle), distance(middle, grey))
      if (jump > GLITCH && distance(before, grey) < jump / 4) glitches.push((n - 1) / o.fps)
    }
    back.push(grey)
    if (back.length > 2) back.shift()
    n += 1
  }
  return {
    seconds: n / o.fps,
    still: still.done().sort((a, b) => b.to - b.from - (a.to - a.from)),
    stillShare: n ? stillTime / (n / o.fps) : 0,
    blank: blank.done(),
    glitches,
    flashes: flashes.times(),
  }
}
