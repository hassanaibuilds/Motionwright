import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { Review } from '@shared/review'
import { withReview } from '@shared/quality'
import type { Quality } from '@shared/quality'
import type { OutputStore } from '../harness/ports'
import { readQuality } from '../quality/store'
import type { VersionRef } from '../quality/store'

type Files = Pick<OutputStore, 'absolutePath' | 'touched'>
const fileOf = (files: Files, r: VersionRef): string =>
  files.absolutePath(r.sessionId, r.outputId, `${r.versionId}/review.json`)

const readJson = async <T>(file: string, schema: z.ZodType<T>): Promise<T | undefined> => {
  const text = await readFile(file, 'utf8').catch(() => undefined)
  if (text === undefined) return undefined
  try {
    return schema.parse(JSON.parse(text))
  } catch {
    return undefined
  }
}

/** The saved review of one version; undefined when there is none or it cannot be read. */
export const readReview = (files: Files, r: VersionRef): Promise<Review | undefined> =>
  readJson(fileOf(files, r), Review)

export async function saveReview(files: Files, r: VersionRef, review: Review): Promise<void> {
  const file = fileOf(files, r)
  await writeFile(`${file}.tmp`, JSON.stringify(review, null, 2))
  await rename(`${file}.tmp`, file)
  files.touched?.(r.sessionId)
}

/** Gate and review as one result, the way the user sees it. */
export async function readResult(files: Files, r: VersionRef): Promise<Quality | undefined> {
  const q = await readQuality(files, r)
  return q && withReview(q, await readReview(files, r))
}

/** B-roll has its title as name, with this in front (`brollRound`). */
const BROLL = /^broll: /
const Skips = z.record(z.string(), z.string())
const skipsFile = (sessionDir: string): string => join(sessionDir, 'verify', 'skip-review.json')

/** The user wants no review for one video: their words, by the video's name. */
export async function skipReview(sessionDir: string, name: string, quote: string): Promise<void> {
  const file = skipsFile(sessionDir)
  const skips = (await readJson(file, Skips)) ?? {}
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify({ ...skips, [name]: quote }))
}

export const skippedWith = async (sessionDir: string, name: string): Promise<string | undefined> =>
  (await readJson(skipsFile(sessionDir), Skips))?.[name.replace(BROLL, '')]
