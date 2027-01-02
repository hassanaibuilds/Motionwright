#!/usr/bin/env node
// Makes a blind comparison of two films (spec 072).
// Usage: pnpm compare:blind <film> <film> --out <new folder> [--title "…"]. MW_FFMPEG names ffmpeg when it is not on PATH.
// The key goes beside the folder, as <folder>-key.json. Keep private films outside the repo.
import { randomInt } from 'node:crypto'
import { mkdir, utimes, writeFile } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { describeFilm, encodeArgs, ffmpeg, LOUDNESS, loudnessFilter } from './films.mjs'
import { page } from './page.mjs'

const look = (bin, file) => ffmpeg(bin, ['-i', file, '-t', '0', '-f', 'null', '-'])

export async function compareBlind({
  films,
  out,
  title,
  bin = 'ffmpeg',
  coin = () => randomInt(2),
}) {
  const seen = await Promise.all(films.map(async (f) => describeFilm(await look(bin, f))))
  const [one, two] = seen
  if (one.width * two.height !== two.width * one.height)
    throw new Error('The films have different shapes, so the comparison would not be fair.')
  // The lower values of the two: neither gets sharper or smoother than it is.
  const small = one.width <= two.width ? one : two
  const fps = Math.min(one.fps, two.fps)
  const notes = one.fps === two.fps ? [] : [`Frame rates differ (${one.fps} and ${two.fps}).`]
  if (one.sound !== two.sound) notes.push('Only one film has sound, which gives it away.')
  await mkdir(out) // fails when it exists, so an old comparison is never mixed up
  const order = coin() ? [1, 0] : [0, 1]
  const name = ['A', 'B']
  for (const [i, n] of order.entries()) {
    const from = films[n]
    const { sound } = seen[n]
    const loudness = sound
      ? loudnessFilter(
          await ffmpeg(bin, [
            ...[
              '-i',
              from,
              '-vn',
              '-af',
              `loudnorm=${LOUDNESS}:print_format=json`,
              '-f',
              'null',
              '-',
            ],
          ]),
        )
      : undefined
    const to = join(out, `${name[i]}.mp4`)
    await ffmpeg(
      bin,
      encodeArgs({ from, to, sound, loudness, fps, width: small.width, height: small.height }),
    )
  }
  await writeFile(join(out, 'index.html'), page(title))
  const then = new Date('2000-01-01T00:00:00Z')
  for (const f of ['A.mp4', 'B.mp4', 'index.html']) await utimes(join(out, f), then, then)
  const key = `${out}-key.json`
  await writeFile(key, JSON.stringify({ A: films[order[0]], B: films[order[1]] }, null, 2))
  return { page: join(out, 'index.html'), key, notes }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: { out: { type: 'string' }, title: { type: 'string', default: 'A or B' } },
  })
  if (positionals.length !== 2 || !values.out) {
    console.error('Usage: pnpm compare:blind <film> <film> --out <new folder> [--title "…"]')
    process.exit(1)
  }
  const made = await compareBlind({
    films: positionals.map((p) => resolve(p)),
    out: resolve(values.out),
    title: values.title,
    bin: process.env.MW_FFMPEG,
  })
  for (const n of made.notes) console.log(`Careful: ${n}`)
  console.log(`Open ${made.page}\nAfter choosing, open ${made.key}`)
}
