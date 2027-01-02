import fs from 'node:fs'
import { join } from 'node:path'
import git from 'isomorphic-git'
import { ensureProjectDir } from '../paths'

/**
 * The git data of a project's restore points (ADR 0034, spec 066): `<sessionDir>/restore/`, outside the
 * project folder so neither the agent nor a hand edit can reach it. The user never sees git.
 */
export type Repo = { fs: typeof fs; dir: string; gitdir: string; cache: object }

export const restoreDir = (sessionDir: string): string => join(sessionDir, 'restore')

/** Opens the restore data, made when missing. `cache` lives for one operation. */
export async function openRepo(sessionDir: string): Promise<Repo> {
  const dir = await ensureProjectDir(sessionDir)
  const repo: Repo = { fs, dir, gitdir: restoreDir(sessionDir), cache: {} }
  if (!fs.existsSync(join(repo.gitdir, 'HEAD')))
    await git.init({ fs, dir, gitdir: repo.gitdir, defaultBranch: 'main' })
  return repo
}

/** One git ref per point, so every point stays readable on its own. */
export const pointRef = (id: string): string => {
  if (!/^[A-Za-z0-9-]{1,80}$/.test(id)) throw new Error('This restore point name is not valid.')
  return `refs/points/${id}`
}
