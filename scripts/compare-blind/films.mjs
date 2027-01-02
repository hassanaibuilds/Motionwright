import { spawn } from 'node:child_process'

export const LOUDNESS = 'I=-14:TP=-1:LRA=11'

/** Runs ffmpeg and returns what it wrote to stderr. */
export const ffmpeg = (bin, args) =>
  new Promise((ok, no) => {
    const p = spawn(bin, ['-hide_banner', '-nostdin', ...args])
    let log = ''
    p.stderr.on('data', (d) => (log += d))
    p.on('error', no)
    p.on('close', (code) => (code === 0 ? ok(log) : no(new Error(log.slice(-800)))))
  })

/** Size, frame rate and sound of a film, from ffmpeg's own description. */
export function describeFilm(log) {
  const size = /Video:.*?\b(\d{2,5})x(\d{2,5})\b/.exec(log)
  const fps = /([\d.]+) fps/.exec(log)
  if (!size || !fps) throw new Error('That is not a film ffmpeg can read.')
  return { width: +size[1], height: +size[2], fps: +fps[1], sound: /Stream.*Audio:/.test(log) }
}

/** The second loudness pass uses what the first one measured, so nothing is squeezed. */
export function loudnessFilter(log) {
  const m = JSON.parse(log.slice(log.lastIndexOf('{'), log.lastIndexOf('}') + 1))
  if (!Number.isFinite(Number(m.input_i))) return undefined // silent
  const of = { I: m.input_i, TP: m.input_tp, LRA: m.input_lra, thresh: m.input_thresh }
  const measured = Object.entries(of).map(([k, v]) => `measured_${k}=${v}`)
  return `loudnorm=${[LOUDNESS, ...measured, `offset=${m.target_offset}`, 'linear=true'].join(':')}`
}

/** Both films go through the same encoder, without names, dates or chapters in the file. */
export const encodeArgs = (o) => [
  ...['-y', '-i', o.from, '-map', '0:v:0', ...(o.sound ? ['-map', '0:a:0'] : [])],
  '-vf',
  `scale=${o.width}:${o.height}:force_original_aspect_ratio=decrease,pad=${o.width}:${o.height}:-1:-1,setsar=1,fps=${o.fps}`,
  ...(o.loudness ? ['-af', o.loudness] : []),
  ...['-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-pix_fmt', 'yuv420p'],
  ...(o.sound ? ['-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-ac', '2'] : []),
  ...['-map_metadata', '-1', '-map_chapters', '-1', '-fflags', '+bitexact'],
  ...['-flags:v', '+bitexact', '-flags:a', '+bitexact', '-movflags', '+faststart', o.to],
]
