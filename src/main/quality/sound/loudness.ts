import { rename, rm } from 'node:fs/promises'
import { extname } from 'node:path'
import { z } from 'zod'
import type { CreativeHost } from '../../verify/host'

export const TARGET_LUFS = -14
export const PEAK_DB = -1
/** Aims a little lower, because compressing the sound again can raise peaks. */
const PEAK_AIM = -1.5
const FILTER = `loudnorm=I=${String(TARGET_LUFS)}:TP=${String(PEAK_AIM)}:LRA=11`

const Level = z.object({
  input_i: z.coerce.number(),
  input_tp: z.coerce.number(),
  input_lra: z.coerce.number(),
  input_thresh: z.coerce.number(),
  target_offset: z.coerce.number(),
})
export type Loudness = { lufs: number; peak: number; silent: boolean }
type Run = { ffmpeg: string; video: string; signal: AbortSignal }

const SILENT = -60
/** ffmpeg writes `-inf` for silence. */
const finite = (json: string): string => json.replace(/"-?inf"/g, '"-99"')

async function level(host: CreativeHost, o: Run): Promise<z.infer<typeof Level> | undefined> {
  const args = ['-hide_banner', '-nostats', '-i', o.video, '-map', '0:a:0?', '-vn']
  const r = await host.run(
    { file: o.ffmpeg, args: [...args, '-af', `${FILTER}:print_format=json`, '-f', 'null', '-'] },
    { signal: o.signal },
  )
  const json = /\{[^{}]*"input_i"[^{}]*\}/.exec(r.stderr)?.[0]
  return json ? Level.parse(JSON.parse(finite(json))) : undefined
}

/** How loud a video is; undefined without a sound track. */
export async function measureLoudness(host: CreativeHost, o: Run): Promise<Loudness | undefined> {
  const l = await level(host, o)
  return l && { lufs: l.input_i, peak: l.input_tp, silent: l.input_i <= SILENT }
}

export const onTarget = (l: Loudness): boolean =>
  Math.abs(l.lufs - TARGET_LUFS) <= 1 && l.peak <= PEAK_DB

/** Brings the sound to −14 LUFS in place. The picture is copied as it is. Silence is left alone. */
export async function levelSound(host: CreativeHost, o: Run): Promise<boolean> {
  const l = await level(host, o)
  if (!l || l.input_i <= SILENT) return false
  if (onTarget({ lufs: l.input_i, peak: l.input_tp, silent: false })) return false
  const measured = `measured_I=${String(l.input_i)}:measured_TP=${String(l.input_tp)}:measured_LRA=${String(l.input_lra)}:measured_thresh=${String(l.input_thresh)}:offset=${String(l.target_offset)}`
  const ext = extname(o.video)
  const out = `${o.video}.level${ext}`
  const codec = ext === '.webm' ? 'libopus' : 'aac'
  const r = await host.run(
    {
      file: o.ffmpeg,
      args: [
        ...['-v', 'error', '-y', '-i', o.video, '-map', '0', '-c', 'copy'],
        ...['-af', `${FILTER}:${measured}`, '-c:a', codec, '-b:a', '192k', '-ar', '48000'],
        ...(ext === '.webm' ? [] : ['-movflags', '+faststart']),
        out,
      ],
    },
    { signal: o.signal },
  )
  if (r.code !== 0) {
    await rm(out, { force: true })
    throw new Error(`The loudness could not be corrected: ${r.stderr.slice(-200)}`)
  }
  await rename(out, o.video)
  return true
}
