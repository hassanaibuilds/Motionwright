import { mkdtemp, readdir, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { describeFilm, encodeArgs, ffmpeg, loudnessFilter } from './films.mjs'
import { compareBlind } from './index.mjs'
import { page } from './page.mjs'

const bin = process.env.MW_REAL_FFMPEG

describe('the blind comparison', () => {
  it('reads what a film is like, and levels a silent one not at all', () => {
    const log =
      'Stream #0:0: Video: h264 (High), yuv420p, 1080x1920 [SAR 1:1], 30 fps\nStream #0:1: Audio: aac'
    expect(describeFilm(log)).toEqual({ width: 1080, height: 1920, fps: 30, sound: true })
    expect(() => describeFilm('nothing')).toThrow('not a film')
    expect(loudnessFilter('x {"input_i":"-inf"}')).toBeUndefined()
  })
  it('puts no names in the page or the file', () => {
    expect(page('<b>')).toContain('&#60;b&#62;')
    const args = encodeArgs({ from: 'old.mp4', to: 'A.mp4', width: 2, height: 2, fps: 30 }).join(
      ' ',
    )
    expect(args).toContain('-map_metadata -1')
  })
  it.skipIf(!bin)(
    'makes two films that differ only in what they show',
    { timeout: 60_000 },
    async () => {
      const dir = await mkdtemp(join(tmpdir(), 'mw-blind-'))
      const make = (name, size, rate, gain) =>
        ffmpeg(bin, [
          ...['-f', 'lavfi', '-i', `testsrc2=s=${size}:r=${rate}:d=4`, '-f', 'lavfi'],
          ...['-i', `sine=f=300:d=4,volume=${gain}`, '-metadata', `title=${name}`, join(dir, name)],
        ])
      await make('old.mp4', '320x180', 30, 0.1)
      await make('new.mp4', '640x360', 60, 1)
      const films = [join(dir, 'old.mp4'), join(dir, 'new.mp4')]
      const made = await compareBlind({
        films,
        out: join(dir, 'test'),
        title: 'Test',
        bin,
        coin: () => 1,
      })
      expect(JSON.parse(await readFile(made.key, 'utf8'))).toEqual({ A: films[1], B: films[0] })
      expect((await readdir(join(dir, 'test'))).sort()).toEqual(['A.mp4', 'B.mp4', 'index.html'])
      const loud = []
      for (const n of ['A.mp4', 'B.mp4']) {
        const file = join(dir, 'test', n)
        const log = await ffmpeg(bin, ['-i', file, '-af', 'ebur128', '-f', 'null', '-'])
        expect(describeFilm(log)).toEqual({ width: 320, height: 180, fps: 30, sound: true })
        expect(log).not.toMatch(/old\.mp4|new\.mp4|\btitle\s*:/)
        expect((await stat(file)).mtimeMs).toBe(Date.UTC(2000, 0, 1))
        loud.push(
          Number(
            log
              .match(/I:\s+-[\d.]+/g)
              ?.at(-1)
              ?.slice(2),
          ),
        )
      }
      expect(Math.abs(loud[0] - loud[1])).toBeLessThan(1)
      await expect(compareBlind({ films, out: join(dir, 'test'), title: '', bin })).rejects.toThrow(
        'EEXIST',
      )
    },
  )
})
