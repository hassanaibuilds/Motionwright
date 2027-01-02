import { basename, dirname } from 'node:path'
import type { Times } from '@shared/timeline'
import { readTimes } from '../timeline/apply'
import type { ToolContext } from '../tools/types'
import type { Prepared } from './run-common'

/** The timeline behind a version whose composition is in `dir`; undefined without one, or when it no longer fits. */
export async function versionTimes(
  ctx: ToolContext,
  p: Prepared,
  dir: string,
): Promise<Times | undefined> {
  const part = basename(dirname(dir)) === 'segments' ? Number(basename(dir)) : undefined
  const joined = p.version.source?.some((s) => s.includes('/segments/')) && part === undefined
  if (joined) return undefined
  return readTimes({
    root: part === undefined ? dir : dirname(dirname(dir)),
    dir,
    segment: part,
    sessionId: ctx.session.id,
    outputs: ctx.outputs,
  }).catch(() => undefined)
}
