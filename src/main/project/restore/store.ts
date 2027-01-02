import { rm } from 'node:fs/promises'
import { dirname, join, relative } from 'node:path'
import git from 'isomorphic-git'
import { z } from 'zod'
import type { FileChange } from '@shared/project'
import { PlanStep } from '@shared/sessions'
import { undoChanges } from './apply'
import { compare } from './compare'
import { openRepo, pointRef } from './repo'
import { makeReachable } from '../reachable'
import type { Repo } from './repo'
import { MAX_FILE_BYTES, stageFolder } from './stage'

/** What a point holds besides the files. */
const PointInfo = z.object({
  plan: z.array(PlanStep).default([]),
  /** Files that were there but are not in the point (too big, or links). */
  leftOut: z.array(z.string()).default([]),
})
type PointInfo = z.infer<typeof PointInfo>

export type Restored = {
  /** What the restore did to the folder: a file made since the point is `deleted`. */
  changed: FileChange[]
  /** Files that could not be put back. */
  kept: string[]
  plan: PlanStep[]
}

export type RestoreStore = {
  /** Saves the project folder and the plan as point `id`, replacing an older point of that name. */
  take: (sessionDir: string, id: string, plan: readonly PlanStep[]) => Promise<void>
  has: (sessionDir: string, id: string) => Promise<boolean>
  /** What changed between two points; `undefined` when one is missing. */
  diff: (sessionDir: string, from: string, to: string) => Promise<FileChange[] | undefined>
  /** A text file as it was at a point; `undefined` when the point or the file is missing. */
  readText: (sessionDir: string, id: string, path: string) => Promise<string | undefined>
  /** Saves the current state as `safetyId`, then puts the folder back to point `id`. */
  restore: (
    sessionDir: string,
    id: string,
    safetyId: string,
    plan: readonly PlanStep[],
  ) => Promise<Restored>
}

export const NO_POINT = 'There is no restore point for this turn.'

const UNDONE = { added: 'deleted', deleted: 'added', changed: 'changed' } as const
const undone = (c: FileChange): FileChange => ({ path: c.path, change: UNDONE[c.change] })

const author = { name: 'Motionwright', email: 'restore@localhost' }

/** A broken index (the app was killed while writing it) only holds what the folder holds: rebuild it. */
async function stage(repo: Repo, maxBytes: number): Promise<string[]> {
  // A script may have been cut off before its own clean-up.
  const deep = (await makeReachable(repo.dir)).map((path) => relative(repo.dir, dirname(path)))
  try {
    return await stageFolder(repo, maxBytes, deep)
  } catch {
    await rm(join(repo.gitdir, 'index'), { force: true })
    repo.cache = {}
    return stageFolder(repo, maxBytes, deep)
  }
}

const find = (repo: Repo, id: string): Promise<string | undefined> =>
  git.resolveRef({ ...repo, ref: pointRef(id) }).catch(() => undefined)

const info = async (repo: Repo, oid: string): Promise<PointInfo> =>
  PointInfo.parse(JSON.parse((await git.readCommit({ ...repo, oid })).commit.message))

/** Restore points of every project (spec 066), one operation at a time per project. */
export function createRestoreStore({ maxBytes = MAX_FILE_BYTES } = {}): RestoreStore {
  const tails = new Map<string, Promise<unknown>>()
  const inOrder = <T>(sessionDir: string, work: (repo: Repo) => Promise<T>): Promise<T> => {
    const run = (tails.get(sessionDir) ?? Promise.resolve()).then(async () =>
      work(await openRepo(sessionDir)),
    )
    const tail = run.catch(() => undefined)
    tails.set(sessionDir, tail)
    void tail.then(() => tails.get(sessionDir) === tail && tails.delete(sessionDir))
    return run
  }
  const save = async (repo: Repo, id: string, plan: readonly PlanStep[]): Promise<PointInfo> => {
    const ref = pointRef(id)
    const point: PointInfo = { plan: [...plan], leftOut: await stage(repo, maxBytes) }
    await git.commit({ ...repo, ref, parent: [], author, message: JSON.stringify(point) })
    return point
  }
  return {
    take: (sessionDir, id, plan) =>
      inOrder(sessionDir, async (repo) => void (await save(repo, id, plan))),
    has: (sessionDir, id) =>
      inOrder(sessionDir, async (repo) => (await find(repo, id)) !== undefined),
    diff: (sessionDir, from, to) =>
      inOrder(sessionDir, async (repo) => {
        const [a, b] = [await find(repo, from), await find(repo, to)]
        return a && b ? compare(repo, git.TREE({ ref: a }), git.TREE({ ref: b })) : undefined
      }),
    readText: (sessionDir, id, path) =>
      inOrder(sessionDir, async (repo) => {
        const oid = await find(repo, id)
        const file =
          oid && (await git.readBlob({ ...repo, oid, filepath: path }).catch(() => undefined))
        return file ? Buffer.from(file.blob).toString('utf8') : undefined
      }),
    restore: (sessionDir, id, safetyId, plan) =>
      inOrder(sessionDir, async (repo) => {
        const oid = await find(repo, id)
        if (!oid) throw new Error(NO_POINT)
        const target = await info(repo, oid)
        const safety = await save(repo, safetyId, plan)
        const changed = await compare(repo, git.TREE({ ref: oid }), git.STAGE())
        const keep = [...target.leftOut, ...safety.leftOut]
        const kept = await undoChanges(repo, oid, changed, keep)
        const done = changed.filter((c) => !kept.includes(c.path)).map(undone)
        return { changed: done, kept, plan: target.plan }
      }),
  }
}
