import { appendFile, mkdtemp, readdir, readFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, it } from 'vitest'
import type { Quality } from '@shared/quality'
import type { Film } from '../quality/film'
import { readFormat } from '../quality/format'
import { processHost } from '../verify/process'
import { createClaudeReviewer } from './claude-reviewer'
import { reviewFilm } from './review'

/**
 * Reviews example films with the real Claude: `MW_REAL_CLAUDE=<claude> MW_REVIEW_SET=<folder>` with `name.mp4` and
 * the request in `name.txt`. It gets no measurements, so what it finds is its own. Adds to `reviews.txt` there.
 */
const path = process.env['MW_REAL_CLAUDE']
const set = process.env['MW_REVIEW_SET']
const files = path && set ? (await readdir(set)).filter((f) => f.endsWith('.mp4')) : []
const ffmpeg = process.env['MW_REAL_FFMPEG'] ?? resolve('ffmpeg')
const ffprobe = process.env['MW_REAL_FFPROBE'] ?? resolve('ffprobe')

describe.skipIf(!files.length)('the reviewer with the real claude', () => {
  it.concurrent.each(files)('%s', { timeout: 400_000 }, async (file) => {
    const signal = new AbortController().signal
    const video = join(set ?? '', file)
    const format = await readFormat(processHost, { ffprobe, video, signal })
    const said = await readFile(video.replace('.mp4', '.txt'), 'utf8')
    const quality: Quality = {
      ...{ versionId: 'v1', result: 'passed', checkedAt: new Date().toISOString(), items: [] },
    }
    const version = { id: 'v1', createdAt: '', files: [file], ...format }
    const film = { output: { sessionId: '' }, version, video, pages: [] } as unknown as Film
    const review = await reviewFilm(
      {
        reviewer: createClaudeReviewer({
          claudePath: async () => path,
          env: () => ({ ...process.env, ANTHROPIC_MODEL: process.env['MW_MODEL'] ?? 'sonnet' }),
        }),
        userTexts: async () => [said],
        ...{ host: processHost, ffmpeg, signal, flip: () => true },
      },
      { sessionDir: await mkdtemp(join(tmpdir(), 'mw-review-real-')), film, quality },
    )
    await appendFile(join(set ?? '', 'reviews.txt'), `## ${file}\n${JSON.stringify(review)}\n`)
  })
})
