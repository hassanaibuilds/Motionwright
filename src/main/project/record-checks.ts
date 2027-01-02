import { realpath, stat } from 'node:fs/promises'
import { isAbsolute, join, relative } from 'node:path'
import type { FinishedItem } from '@shared/project'
import { projectDir } from './paths'
import { recordTemplates } from './templates'

/** True when `file` is a real file inside the project folder (a link may not lead out of it). */
async function isProjectFile(root: string, file: string): Promise<boolean> {
  try {
    const real = await realpath(join(root, file))
    const path = relative(await realpath(root), real)
    return !path.startsWith('..') && !isAbsolute(path) && (await stat(real)).isFile()
  } catch {
    return false
  }
}

/** Items `PROJECT.json` lists as finished whose file does not exist (spec 066, R&D test 7). */
export async function missingFinished(
  sessionDir: string,
  finished: readonly FinishedItem[],
): Promise<FinishedItem[]> {
  const root = projectDir(sessionDir)
  const there = await Promise.all(finished.map((f) => isProjectFile(root, f.file)))
  return finished.filter((_f, i) => !there[i])
}

export const missingLine = (items: readonly FinishedItem[]): string =>
  `Listed as finished, but the file does not exist: ${items.map((f) => `${f.item} (${f.file})`).join(', ')}.`

const lines = (text: string): string[] =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean)
const HEAD = new Set(lines(recordTemplates({ brief: '', notes: [], plan: [] })['DECISIONS.md']))

/** Entries of `DECISIONS.md` that were there before and are changed or gone now: it is only added to. */
export function lostDecisions(before: string, now: string): string[] {
  const left = lines(now)
  return lines(before).filter((line) => {
    if (HEAD.has(line)) return false
    const at = left.indexOf(line)
    if (at === -1) return true
    left.splice(at, 1)
    return false
  })
}

const QUOTED = 5
const QUOTE_CHARS = 200

export const lostDecisionsLine = (lost: readonly string[]): string => {
  const quotes = lost.slice(0, QUOTED).map((l) => `"${l.slice(0, QUOTE_CHARS)}"`)
  const more = lost.length > QUOTED ? ` and ${lost.length - QUOTED} more` : ''
  return `Earlier decisions were changed or removed in DECISIONS.md: ${quotes.join(', ')}${more}.`
}
