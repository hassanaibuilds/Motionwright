import { readFile, rename, writeFile } from 'node:fs/promises'
import { Quality, resultOf } from '@shared/quality'
import type { QualityItem } from '@shared/quality'
import type { OutputStore } from '../harness/ports'

/** Where a version lives: the session, the output and `v<n>`. */
export type VersionRef = { sessionId: string; outputId: string; versionId: string }
type Files = Pick<OutputStore, 'absolutePath'>

const fileOf = (files: Files, r: VersionRef): string =>
  files.absolutePath(r.sessionId, r.outputId, `${r.versionId}/quality.json`)

/** The saved result of one version; undefined when it was never checked or the file is unreadable. */
export async function readQuality(files: Files, r: VersionRef): Promise<Quality | undefined> {
  const text = await readFile(fileOf(files, r), 'utf8').catch(() => undefined)
  if (text === undefined) return undefined
  try {
    const q = Quality.safeParse(JSON.parse(text))
    return q.success ? q.data : undefined
  } catch {
    return undefined
  }
}

export async function saveQuality(
  files: Files & Pick<OutputStore, 'touched'>,
  r: VersionRef,
  q: Quality,
): Promise<Quality> {
  const file = fileOf(files, r)
  await writeFile(`${file}.tmp`, JSON.stringify(q, null, 2))
  await rename(`${file}.tmp`, file)
  files.touched?.(r.sessionId)
  return q
}

/** The same result with other lines; the video's result is worked out again. */
export const withItems = (q: Quality, items: QualityItem[]): Quality => ({
  ...q,
  items,
  result: resultOf(items),
})
