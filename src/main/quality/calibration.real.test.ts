import { appendFile, readFile, readdir } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { describe, it } from 'vitest'
import { processHost } from '../verify/process'
import { judge } from './gate'
import type { Film } from './film'

/**
 * Measures example films with the real tools: `MW_QUALITY_SET=<folder>` with `name.mp4` files and, when there is
 * one, the page in `name/`. Writes `results.txt` into that folder; the numbers go into docs/research/quality-calibration.md.
 */
const set = process.env['MW_QUALITY_SET']
const tools = {
  script: resolve('node_modules/hyperframes/dist/cli.js'),
  browser: process.env['MW_REAL_CHROME'] ?? '',
  ffmpeg: process.env['MW_REAL_FFMPEG'] ?? '',
  ffprobe: process.env['MW_REAL_FFPROBE'] ?? '',
}
const files = set ? (await readdir(set)).filter((f) => f.endsWith('.mp4')) : []

describe.skipIf(!files.length)('calibration', () => {
  it.each(files)('%s', { timeout: 400_000 }, async (file) => {
    const name = file.replace('.mp4', '')
    const dir = join(set ?? '', name)
    const inside: string[] = await readdir(dir).catch(() => [])
    const parts = inside.filter((f) => /^\d+$/.test(f)).sort()
    const own = inside.includes('index.html')
    let offset = 0
    const pages: Film['pages'] = []
    for (const d of own ? [dir] : parts.map((p) => join(dir, p))) {
      const html = await readFile(join(d, 'index.html'), 'utf8')
      const seconds = Number(/data-duration="([\d.]+)"/.exec(html)?.[1])
      pages.push({ dir: d, seconds, offset })
      offset += seconds
    }
    const version = { id: 'v1', createdAt: '', files: [file] }
    const film = { output: {}, version, video: join(set ?? '', file), pages } as unknown as Film
    const started = Date.now()
    const q = await judge(
      { host: processHost, tools, signal: new AbortController().signal, now: () => new Date() },
      film,
      { target: undefined, final: true },
    )
    const said = q.items
      .filter((i) => i.status !== 'passed' && !(i.status === 'not-measured' && !pages.length))
      .map((i) => `  ${i.status.padEnd(12)} ${i.check}: ${i.message.slice(0, 260)}`)
    const head = `## ${name}: ${q.result} (${String(Date.now() - started)} ms)`
    await appendFile(join(set ?? '', 'results.txt'), [head, ...said, ''].join('\n'))
  })
})
