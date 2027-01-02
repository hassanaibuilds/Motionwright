import git from 'isomorphic-git'
import type { Walker, WalkerEntry } from 'isomorphic-git'
import type { FileChange } from '@shared/project'
import type { Repo } from './repo'

const fileOid = async (entry: WalkerEntry | null | undefined): Promise<string | undefined> =>
  entry && (await entry.type()) === 'blob' ? entry.oid() : undefined

/** What changed from `before` to `after`, sorted by path. */
export async function compare(repo: Repo, before: Walker, after: Walker): Promise<FileChange[]> {
  const changes: FileChange[] = []
  await git.walk({
    ...repo,
    trees: [before, after],
    map: async (path, [a, b]) => {
      const [old, now] = [await fileOid(a), await fileOid(b)]
      if (old !== now) changes.push({ path, change: !old ? 'added' : !now ? 'deleted' : 'changed' })
      return undefined
    },
  })
  return changes.sort((a, b) => (a.path < b.path ? -1 : 1))
}
