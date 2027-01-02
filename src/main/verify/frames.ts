import { mkdir, mkdtemp, readdir, rm } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import type { Moment } from '../timeline/moments'
import { renderEnv } from '../tools/packs/video/render-args'
import { keyframeArgs } from './contact-sheet'
import type { SheetCell } from './contact-sheet'
import type { CreativeHost } from './host'
import type { HyperframesTools } from './modules'

/** `0:12.3` */
export const clock = (s: number): string =>
  `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`

export const frameLabel = (m: Moment): string => `${clock(m.seconds)} ${m.label}`.trim()

type Common = {
  host: CreativeHost
  tools: HyperframesTools
  moments: readonly Moment[]
  /** Folder for the pictures. */
  out: string
  signal: AbortSignal
}

/** Frames of a rendered video, `width` pixels wide. */
export async function videoFrames(
  o: Common & { video: string; width: number; alpha?: boolean },
): Promise<SheetCell[]> {
  await mkdir(o.out, { recursive: true })
  const cells: SheetCell[] = []
  for (const [i, m] of o.moments.entries()) {
    const src = join(o.out, `frame-${i + 1}.png`)
    await o.host.run(
      { file: o.tools.ffmpeg, args: keyframeArgs(o.video, m.seconds, src, o.width, o.alpha) },
      { signal: o.signal },
    )
    cells.push({ src, label: frameLabel(m) })
  }
  return cells
}

/** Frames of a composition, drawn from its page without a render, at full size. */
export async function pageFrames(o: Common & { dir: string }): Promise<SheetCell[]> {
  await mkdir(dirname(o.out), { recursive: true })
  await rm(o.out, { recursive: true, force: true })
  await mkdir(o.out)
  const raw = await mkdtemp(join(o.out, 'raw-'))
  const at = o.moments.map((m) => String(m.seconds)).join(',')
  const args = [o.tools.script, 'snapshot', o.dir, '--at', at, '--no-end', '-o', raw]
  const r = await o.host.run(
    { file: process.execPath, args, env: renderEnv(o.tools) },
    { signal: o.signal },
  )
  const files = (await readdir(raw)).filter((f) => /^frame-\d+.*\.png$/.test(f)).sort()
  if (r.code !== 0 || files.length !== o.moments.length)
    throw new Error(`The page could not be drawn: ${(r.stderr || r.stdout).trim().slice(-500)}`)
  return o.moments.map((m, i) => ({ src: join(raw, files[i] ?? ''), label: frameLabel(m) }))
}
