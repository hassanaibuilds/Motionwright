import { mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createReadStream } from 'node:fs'
import type { QualityItem } from '@shared/quality'
import { renderEnv } from '../../tools/packs/video/render-args'
import type { CreativeHost } from '../../verify/host'
import type { HyperframesTools } from '../../verify/modules'
import { clockList, item } from '../item'

type Options = {
  tools: HyperframesTools
  dir: string
  seconds: number
  offset: number
  signal: AbortSignal
}

/** Draws the given moments and returns each as raw small pixels, in the order of `at`. */
async function draw(host: CreativeHost, o: Options, at: readonly number[], tmp: string) {
  const out = await mkdtemp(join(tmp, 'draw-'))
  const args = ['snapshot', o.dir, '--at', at.join(','), '--no-end', '-o', out]
  const r = await host.run(
    { file: process.execPath, args: [o.tools.script, ...args], env: renderEnv(o.tools) },
    { signal: o.signal },
  )
  const files = (await readdir(out)).filter((f) => f.endsWith('.png'))
  const named = new Map(files.map((f) => [Number(/-at-([\d.]+)s/.exec(f)?.[1]), join(out, f)]))
  if (r.code !== 0 || files.length < at.length)
    throw new Error('The page could not be drawn twice.')
  return Promise.all(
    at.map(async (t) => {
      const nearest = [...named].sort((a, b) => Math.abs(a[0] - t) - Math.abs(b[0] - t))[0]?.[1]
      const raw = `${nearest ?? ''}.rgb`
      await host.run(
        {
          file: o.tools.ffmpeg,
          args: [
            ...['-v', 'error', '-y', '-i', nearest ?? '', '-vf', 'scale=480:-2:flags=area'],
            ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', raw],
          ],
        },
        { signal: o.signal },
      )
      const parts: Buffer[] = []
      for await (const c of createReadStream(raw)) parts.push(c as Buffer)
      return Buffer.concat(parts)
    }),
  )
}

const DIFFERENT = 12
/** Share of pixels that must differ; anti-aliasing stays far below. */
const SHARE = 0.0005
const differs = (a: Buffer, b: Buffer): boolean => {
  if (a.length !== b.length || a.length === 0) return true
  let n = 0
  for (let i = 0; i < a.length; i += 1) if (Math.abs((a[i] ?? 0) - (b[i] ?? 0)) > DIFFERENT) n += 1
  return n / a.length > SHARE
}

/** Draws a few moments forwards and backwards: a page that depends on chance or on the clock differs. */
export async function sameTwice(host: CreativeHost, o: Options): Promise<QualityItem> {
  const at = [0.15, 0.4, 0.65, 0.9].map((s) => Math.round(s * o.seconds * 100) / 100)
  const tmp = await mkdtemp(join(tmpdir(), 'mw-redraw-'))
  try {
    const [first, second] = await Promise.all([
      draw(host, o, at, tmp),
      draw(host, o, [...at].reverse().slice(0, 3), tmp),
    ])
    const again = [...at].reverse().slice(0, 3)
    const bad = again.filter((t, i) =>
      differs(first[at.indexOf(t)] ?? Buffer.alloc(0), second[i] ?? Buffer.alloc(0)),
    )
    if (!bad.length) return item('redraw', 'passed', 'The picture is the same when drawn again.')
    const times = bad.map((t) => t + o.offset)
    return item(
      'redraw',
      'failed',
      `The picture changes when drawn again, at ${clockList(times)}.`,
      {
        at: times,
        fix: 'Remove Math.random, Date.now and anything that adds up over frames: each frame may depend only on the time.',
      },
    )
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}
