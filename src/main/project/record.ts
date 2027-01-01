import { randomUUID } from 'node:crypto'
import { link, lstat, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ProjectInfo } from '@shared/project'
import { ensureProjectDir, projectDir } from './paths'
import { RECORD_FILES, recordTemplates } from './templates'
import type { RecordFile, Seed } from './templates'

/** The record as read from disk. A missing or broken file is named in `problems`, never guessed. */
export type ProjectRecord = {
  direction: string
  decisions: string
  info: ProjectInfo
  problems: string[]
}

const exists = async (file: string): Promise<boolean> =>
  (await lstat(file).catch(() => undefined)) !== undefined

/** Writes a whole new file in one step and never replaces one that appeared meanwhile. */
async function createFile(file: string, content: string): Promise<void> {
  const tmp = `${file}.${randomUUID()}.tmp`
  await writeFile(tmp, content)
  try {
    await link(tmp, file)
  } catch (err) {
    if (await exists(file)) return
    // A disk without hard links: fall back to an exclusive write.
    if (!(err instanceof Error)) throw err
    await writeFile(file, content, { flag: 'wx' })
  } finally {
    await rm(tmp, { force: true })
  }
}

/**
 * Makes the record files a project does not have yet (ADR 0034, spec 066) and returns their names. Files that
 * exist are never touched, so an older chat gets the files once, filled from its brief, notes and plan.
 */
export async function ensureRecord(sessionDir: string, seed: Seed): Promise<RecordFile[]> {
  const dir = await ensureProjectDir(sessionDir)
  const templates = recordTemplates(seed)
  const made: RecordFile[] = []
  for (const name of RECORD_FILES) {
    if (await exists(join(dir, name))) continue
    await createFile(join(dir, name), templates[name])
    made.push(name)
  }
  return made
}

/** Reads what every turn needs from the record. */
export async function readRecord(sessionDir: string): Promise<ProjectRecord> {
  const problems: string[] = []
  const read = async (name: RecordFile): Promise<string> => {
    try {
      const file = join(projectDir(sessionDir), name)
      // A link could lead out of the project folder.
      if (!(await lstat(file)).isFile()) throw new Error('not a file')
      return await readFile(file, 'utf8')
    } catch {
      problems.push(`${name} is missing or cannot be read.`)
      return ''
    }
  }
  const [direction, decisions, raw] = [
    await read('DIRECTION.md'),
    await read('DECISIONS.md'),
    await read('PROJECT.json'),
  ]
  let info = ProjectInfo.parse({})
  if (raw)
    try {
      info = ProjectInfo.parse(JSON.parse(raw))
    } catch {
      problems.push('PROJECT.json is not valid, so the app ignored it. Fix it.')
    }
  return { direction, decisions, info, problems }
}
