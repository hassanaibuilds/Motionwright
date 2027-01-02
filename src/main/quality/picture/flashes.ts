/**
 * Flashes that could harm viewers, after WCAG 2.3.1: a flash is a pair of opposite changes in relative luminance
 * of 10% or more where the darker side is below 0.80 (or the same with saturated red), over a quarter of a field
 * of about a third of the picture. More than 3 flashes in any second fail.
 */
const LIMIT = 3
const STEP = 0.1
const DARK = 0.8
const RED_STEP = 20
/** Share of a field that must change at the same moment. */
const AREA = 0.25
/** A change may take this many frames to reach all its pixels. */
const SPREAD = 2

const LINEAR = Float32Array.from({ length: 256 }, (_, v) => {
  const c = v / 255
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
})

/** Follows one value per pixel and tells when it turned by at least `step`: +1, -1 or 0. */
const follower = (size: number, step: number, dark: number) => {
  const extreme = new Float32Array(size).fill(Number.NaN)
  const direction = new Int8Array(size)
  return (i: number, value: number): number => {
    const from = extreme[i] ?? 0
    if (Number.isNaN(from)) {
      extreme[i] = value
      return 0
    }
    const d = direction[i] ?? 0
    const change = value - from
    if ((d > 0 && change > 0) || (d < 0 && change < 0)) extreme[i] = value
    else if (Math.abs(change) >= step && Math.min(value, from) < dark) {
      extreme[i] = value
      direction[i] = change > 0 ? 1 : -1
      return change > 0 ? 1 : -1
    }
    return 0
  }
}

export type FlashWatcher = {
  frame: (rgb: Uint8Array, seconds: number) => void
  times: () => number[]
}

/** Feed it every frame of the film in order; `times` lists the seconds where the limit was broken. */
export function watchFlashes(width: number, height: number): FlashWatcher {
  const size = width * height
  const light = follower(size, STEP, DARK)
  const red = follower(size, RED_STEP, Number.POSITIVE_INFINITY)
  const fw = Math.ceil(width / 3)
  const fh = Math.ceil(height / 3)
  const fields: {
    x: number
    y: number
    turns: { at: number; sign: number }[]
    recent: number[]
  }[] = []
  for (let y = 0; y + fh <= height + 1; y += Math.ceil(fh / 2))
    for (let x = 0; x + fw <= width + 1; x += Math.ceil(fw / 2))
      fields.push({ x, y, turns: [], recent: [] })
  const signs = [new Int8Array(size), new Int8Array(size)]
  const broken: number[] = []

  const count = (map: Int8Array, x0: number, y0: number): number => {
    let sum = 0
    for (let y = y0; y < Math.min(height, y0 + fh); y += 1)
      for (let x = x0; x < Math.min(width, x0 + fw); x += 1) sum += map[y * width + x] ?? 0
    return sum
  }
  return {
    frame: (rgb, seconds) => {
      for (let i = 0; i < size; i += 1) {
        const r = LINEAR[rgb[i * 3] ?? 0] ?? 0
        const g = LINEAR[rgb[i * 3 + 1] ?? 0] ?? 0
        const b = LINEAR[rgb[i * 3 + 2] ?? 0] ?? 0
        signs[0]![i] = light(i, 0.2126 * r + 0.7152 * g + 0.0722 * b)
        const isRed = r / (r + g + b || 1) >= 0.8
        signs[1]![i] = red(i, isRed ? Math.max(0, (r - g - b) * 320) : 0)
      }
      for (const f of fields) {
        const sums = signs.map((s) => count(s, f.x, f.y))
        const sum =
          Math.abs(sums[0] ?? 0) >= Math.abs(sums[1] ?? 0) ? (sums[0] ?? 0) : (sums[1] ?? 0)
        f.recent = [...f.recent, sum].slice(-SPREAD)
        const total = f.recent.reduce((a, n) => a + n, 0)
        if (Math.abs(total) < AREA * fw * fh) continue
        const sign = Math.sign(total)
        f.recent = []
        if (f.turns.at(-1)?.sign === sign) continue
        f.turns = [...f.turns.filter((t) => seconds - t.at < 1), { at: seconds, sign }]
        // Two opposite turns are one flash.
        if (f.turns.length > LIMIT * 2) broken.push(seconds)
      }
    },
    times: () => [...new Set(broken.map((t) => Math.floor(t)))],
  }
}
