import type { VideoTarget } from '@shared/design-targets'
import type { QualityItem } from '@shared/quality'
import type { CreativeHost } from '../verify/host'
import { item } from './item'

export type Format = { width: number; height: number; fps: number; seconds: number; audio: boolean }

/** Size, frame rate, length and whether there is sound, from ffprobe. */
export async function readFormat(
  host: CreativeHost,
  o: { ffprobe: string; video: string; signal: AbortSignal },
): Promise<Format> {
  const args = [
    '-v',
    'error',
    '-show_entries',
    'stream=codec_type,width,height,avg_frame_rate,duration:format=duration',
  ]
  const r = await host.run(
    { file: o.ffprobe, args: [...args, '-of', 'json', o.video] },
    { signal: o.signal },
  )
  const raw = JSON.parse(r.stdout || '{}') as {
    streams?: {
      codec_type?: string
      width?: number
      height?: number
      avg_frame_rate?: string
      duration?: string
    }[]
    format?: { duration?: string }
  }
  const video = raw.streams?.find((s) => s.codec_type === 'video')
  const [num = 0, den = 1] = (video?.avg_frame_rate ?? '').split('/').map(Number)
  // The sound may end a little later than the picture; the picture counts.
  const seconds = Number(video?.duration) || Number(raw.format?.duration)
  if (!video?.width || !video.height || !(num / den > 0) || !(seconds > 0))
    throw new Error('The file is not a readable video.')
  return {
    width: video.width,
    height: video.height,
    fps: num / den,
    seconds,
    audio: raw.streams?.some((s) => s.codec_type === 'audio') ?? false,
  }
}

const FRAMES = 2

/** Compares the file with its target and with the length that was asked for. */
export function formatItem(
  f: Format,
  want: { target: VideoTarget | undefined; seconds: number | undefined; final: boolean },
): QualityItem {
  const wrong: string[] = []
  const { target } = want
  if (target && (f.width !== target.canvas.width || f.height !== target.canvas.height))
    wrong.push(
      `it is ${String(f.width)}x${String(f.height)}, not ${String(target.canvas.width)}x${String(target.canvas.height)}`,
    )
  if (target && want.final && Math.abs(f.fps - target.fps) > 0.1)
    wrong.push(`it has ${f.fps.toFixed(1)} frames a second, not ${String(target.fps)}`)
  if (want.seconds && Math.abs(f.seconds - want.seconds) > FRAMES / f.fps + 0.01)
    wrong.push(`it lasts ${f.seconds.toFixed(2)} s, not ${want.seconds.toFixed(2)} s`)
  return wrong.length
    ? item('format', 'failed', `The file is not as planned: ${wrong.join('; ')}.`, {
        fix: 'Check data-duration, the size and the target, then render again.',
      })
    : item('format', 'passed', `${String(f.width)}x${String(f.height)}, ${f.seconds.toFixed(1)} s.`)
}
