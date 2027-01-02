import git from 'isomorphic-git'
import type { WalkerEntry } from 'isomorphic-git'
import { PROTECTED_FOLDERS } from '../paths'
import type { Repo } from './repo'

/** Files over this size are not in restore points (decided with the owner, spec 066). */
export const MAX_FILE_BYTES = 50 * 1024 * 1024

const LINK_MODE = 0o120000

const name = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

/** Too big, or a link (it could lead out of the project folder). */
async function isLeftOut(entry: WalkerEntry, maxBytes: number): Promise<boolean> {
  if ((await entry.mode()) === LINK_MODE) return true
  return ((await entry.stat())?.size ?? 0) > maxBytes
}

/**
 * Brings the git index in line with the project folder and returns the files it leaves out. `.gitignore`
 * files have no say: everything the agent can edit must be restorable. `deep` = folders that
 * hold something too deep to open; they are left out whole.
 */
export async function stageFolder(
  repo: Repo,
  maxBytes = MAX_FILE_BYTES,
  deep: readonly string[] = [],
): Promise<string[]> {
  const leftOut: string[] = [...deep]
  const add: string[] = []
  const gone: string[] = []
  await git.walk({
    ...repo,
    trees: [git.WORKDIR(), git.STAGE()],
    map: async (path, [work, staged]) => {
      if (path === '.') return undefined
      if (deep.includes(path)) return null
      const workType = await work?.type()
      if (workType === 'tree' && PROTECTED_FOLDERS.includes(name(path))) return null
      const stagedFile = (await staged?.type()) === 'blob'
      const skip = workType === 'blob' && work ? await isLeftOut(work, maxBytes) : false
      if (skip) leftOut.push(path)
      if (workType !== 'blob' || skip) {
        if (stagedFile) gone.push(path)
      } else if (!stagedFile || (await work?.oid()) !== (await staged?.oid())) add.push(path)
      return undefined
    },
  })
  for (const filepath of gone) await git.remove({ ...repo, filepath })
  if (add.length) await git.add({ ...repo, filepath: add, force: true, parallel: false })
  return leftOut
}
