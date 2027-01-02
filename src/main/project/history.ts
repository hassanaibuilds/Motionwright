import { lstat, readFile, readdir } from 'node:fs/promises'
import { basename, dirname, join } from 'node:path'
import { projectDir } from './paths'

const SHOWN = 5
const LINE_MAX = 400
/** A history file is a few lines; anything huge is not one. */
const FILE_MAX = 256 * 1024

type History = { lines: string[]; changed: number }

async function readHistory(sessionDir: string): Promise<History> {
  const file = join(projectDir(sessionDir), 'HISTORY.md')
  const info = await lstat(file).catch(() => undefined)
  if (!info?.isFile() || info.size > FILE_MAX) return { lines: [], changed: 0 }
  const text = await readFile(file, 'utf8').catch(() => '')
  const lines = text
    .split('\n')
    .filter((l) => /^- \S/.test(l))
    .map((l) => l.slice(2, 2 + LINE_MAX).trim())
  return { lines, changed: info.mtimeMs }
}

/**
 * The last videos finished in the other chats on this computer (spec 068), newest first, so a new video does
 * not repeat them. Empty once this project has its own history: the agent then reads that file.
 */
export async function recentVideos(sessionDir: string): Promise<string[]> {
  if ((await readHistory(sessionDir)).lines.length > 0) return []
  const all = dirname(sessionDir)
  const names = await readdir(all).catch(() => [])
  const others = await Promise.all(
    names.filter((n) => n !== basename(sessionDir)).map((n) => readHistory(join(all, n))),
  )
  return others
    .sort((a, b) => b.changed - a.changed)
    .flatMap((h) => h.lines.toReversed())
    .slice(0, SHOWN)
}
