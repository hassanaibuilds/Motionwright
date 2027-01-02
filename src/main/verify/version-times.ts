import { basename, dirname } from 'node:path'
import type { Times } from '@shared/timeline'
import { readTimes } from '../timeline/apply'
import type { ToolContext } from '../tools/types'
import type { Prepared } from './run-common'

/** True when the version was joined from parts; a single part names only its own files. */
export const isJoined = (source: readonly string[] | undefined, note = ''): boolean =>
  note.startsWith('joined') ||
  new Set(source?.flatMap((s) => /\/segments\/(\d+)\//.exec(s)?.[1] ?? [])).size > 1

/**
 * The timeline behind a version whose composition is in `dir` (the first part, when joined). Empty without a
 * timeline; `problem` when there is one that no longer fits.
 */
export async function versionTimes(
  ctx: Pick<ToolContext, 'session' | 'outputs'>,
  p: Prepared,
  dir: string,
): Promise<{ times?: Times | undefined; problem?: string }> {
  const inPart = basename(dirname(dir)) === 'segments'
  const root = inPart ? dirname(dirname(dir)) : dir
  const joined = isJoined(p.version.source, p.version.note)
  try {
    const times = await readTimes({
      root,
      dir: joined ? root : dir,
      segment: inPart && !joined ? Number(basename(dir)) : undefined,
      sessionId: ctx.session.id,
      outputs: ctx.outputs,
    })
    return { times }
  } catch (e) {
    return { problem: e instanceof Error ? e.message : String(e) }
  }
}
