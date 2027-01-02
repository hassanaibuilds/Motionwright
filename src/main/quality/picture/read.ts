import { createReadStream } from 'node:fs'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { CreativeHost } from '../../verify/host'
import { analysePicture } from './analyse'
import type { Picture } from './analyse'

/** The longer side of the small frames the picture checks read. */
const SIDE = 128

async function* framesOf(file: string, size: number): AsyncIterable<Uint8Array> {
  let rest = Buffer.alloc(0)
  for await (const chunk of createReadStream(file, { highWaterMark: size * 32 })) {
    const all = Buffer.concat([rest, chunk as Buffer])
    let at = 0
    for (; at + size <= all.length; at += size) yield all.subarray(at, at + size)
    rest = all.subarray(at)
  }
}

/** Draws every frame small into a scratch file and analyses it. The scratch file is always removed. */
export async function readPicture(
  host: CreativeHost,
  o: {
    ffmpeg: string
    video: string
    width: number
    height: number
    fps: number
    signal: AbortSignal
  },
): Promise<Picture> {
  const scale = SIDE / Math.max(o.width, o.height)
  const even = (n: number): number => Math.max(2, Math.round((n * scale) / 2) * 2)
  const [width, height] = [even(o.width), even(o.height)]
  const dir = await mkdtemp(join(tmpdir(), 'mw-picture-'))
  const raw = join(dir, 'frames.rgb')
  try {
    const filter = `scale=${String(width)}:${String(height)}:flags=area`
    const r = await host.run(
      {
        file: o.ffmpeg,
        args: [
          ...['-v', 'error', '-y', '-i', o.video, '-an', '-vf', filter],
          ...['-f', 'rawvideo', '-pix_fmt', 'rgb24', raw],
        ],
      },
      { signal: o.signal },
    )
    if (r.code !== 0) throw new Error(`The picture could not be read: ${r.stderr.slice(-200)}`)
    return await analysePicture(framesOf(raw, width * height * 3), { width, height, fps: o.fps })
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
