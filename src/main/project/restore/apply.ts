import { randomUUID } from 'node:crypto'
import { lstat, mkdir, rename, rm, rmdir, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import git from 'isomorphic-git'
import type { FileChange } from '@shared/project'
import type { Repo } from './repo'

const stat = (file: string) => lstat(file).catch(() => undefined)

/** Throws unless every existing folder on the way to `path` is a real folder (a link could lead outside). */
async function checkParents(dir: string, path: string): Promise<void> {
  let at = dir
  for (const part of path.split('/').slice(0, -1)) {
    at = join(at, part)
    const s = await stat(at)
    if (s && !s.isDirectory()) throw new Error(`${part} is not a folder.`)
  }
}

/** Deletes the folders on the way to a removed file that are now empty. */
async function pruneFolders(dir: string, path: string): Promise<void> {
  for (let at = dirname(path); at !== '.'; at = dirname(at))
    try {
      await rmdir(join(dir, at))
    } catch {
      return
    }
}

async function putBack(repo: Repo, oid: string, path: string): Promise<void> {
  const file = join(repo.dir, path)
  const { blob } = await git.readBlob({ ...repo, oid, filepath: path })
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.${randomUUID()}.tmp`
  try {
    await writeFile(tmp, blob)
    await rename(tmp, file)
  } finally {
    await rm(tmp, { force: true })
  }
}

/**
 * Undoes `changes` in the project folder with the files of point `oid`. A file or folder in `keep` (not in the
 * safety point, so it could not be brought back) is never touched. Returns the paths that could not be undone.
 */
export async function undoChanges(
  repo: Repo,
  oid: string,
  changes: readonly FileChange[],
  keep: readonly string[],
): Promise<string[]> {
  const kept: string[] = []
  const each = async (list: readonly FileChange[], act: (path: string) => Promise<void>) => {
    for (const { path } of list)
      try {
        if (keep.some((k) => path === k || path.startsWith(`${k}/`)))
          throw new Error('This file is not in the restore point.')
        await checkParents(repo.dir, path)
        await act(path)
      } catch {
        kept.push(path)
      }
  }
  // Deletes first: a new folder may sit where an old file goes, or the other way round.
  await each(
    changes.filter((c) => c.change === 'added'),
    async (path) => {
      await rm(join(repo.dir, path), { force: true })
      await pruneFolders(repo.dir, path)
    },
  )
  await each(
    changes.filter((c) => c.change !== 'added'),
    (path) => putBack(repo, oid, path),
  )
  return kept
}
