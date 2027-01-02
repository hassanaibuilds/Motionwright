import { VIDEO_TARGETS, VideoTargetId } from '@shared/design-targets'
import type { Quality } from '@shared/quality'
import type { JobResult, JobRunContext } from '../tools/types'
import type { CreativeHost } from '../verify/host'
import { hyperframesTools } from '../verify/modules'
import { readFilm, stampPages } from './film'
import { judge } from './gate'
import { item } from './item'
import { report } from './report'
import { MAX_FAILED_FINALS, SHOW_USER, noteFailedFinal } from './rounds'
import { readQuality, saveQuality } from './store'
import type { VersionRef } from './store'

type Ctx = Pick<JobRunContext, 'sessionDir' | 'modulePath' | 'signal'> & {
  outputs: Pick<JobRunContext['outputs'], 'get' | 'absolutePath' | 'touched'>
} & Partial<Pick<JobRunContext, 'report'>>

/** Judges one rendered version. A gate that cannot run says so; it never passes. */
export async function judgeVersion(
  host: CreativeHost,
  ctx: Ctx,
  ref: VersionRef,
  final: boolean,
): Promise<Quality> {
  const output = await ctx.outputs.get(ref.sessionId, ref.outputId)
  const version = output?.versions.find((v) => v.id === ref.versionId)
  const rel = version?.files.find((f) => /\.(mp4|mov|webm)$/i.test(f))
  if (!output || !version || !rel) throw new Error('There is no video to check.')
  const found = await hyperframesTools(ctx.modulePath)
  const failed = (why: string): Quality => ({
    versionId: version.id,
    result: 'look',
    checkedAt: host.now().toISOString(),
    items: [item('format', 'not-measured', why)],
  })
  const work = async (): Promise<Quality> => {
    if (!found.ok) return failed(found.error)
    const video = ctx.outputs.absolutePath(ref.sessionId, ref.outputId, rel)
    const film = await readFilm({ sessionDir: ctx.sessionDir, output, version, video })
    const id = VideoTargetId.safeParse(output.destination)
    return judge(
      { host, tools: found.tools, signal: ctx.signal, now: host.now },
      film,
      { target: id.success ? VIDEO_TARGETS[id.data] : undefined, final },
      (step) => ctx.report?.({ step }),
    )
  }
  return work().catch((e: unknown) => {
    if (ctx.signal.aborted) throw e
    return failed(e instanceof Error ? e.message : String(e))
  })
}

/** Judges a final and saves the result next to it. */
export async function checkVersion(
  host: CreativeHost,
  ctx: Ctx,
  ref: VersionRef,
): Promise<Quality> {
  const quality = await judgeVersion(host, ctx, ref, true)
  // A result that cannot be saved is made again at the next start; the video itself is fine.
  return saveQuality(ctx.outputs, ref, quality).catch(() => quality)
}

/**
 * Every final video goes through the gate before its job ends, so the agent cannot skip it (ADR 0035). The
 * result joins the job's summary.
 */
export async function withGate(
  host: CreativeHost,
  ctx: JobRunContext,
  sessionId: string,
  done: JobResult,
  /** The video's key in `rounds.ts`; none for graphics over footage. */
  round?: string,
): Promise<JobResult> {
  const lines: string[] = []
  let failed = false
  for (const h of done.handles) {
    const ref = { sessionId, ...h }
    const made = (await ctx.outputs.get(sessionId, h.outputId))?.versions.find(
      (v) => v.id === h.versionId,
    )
    const known = await readQuality(ctx.outputs, ref)
    if (!known) await stampPages(ctx.sessionDir, made?.source ?? [], h)
    const q = known ?? (await checkVersion(host, ctx, ref))
    failed ||= q.result === 'not-passed'
    lines.push(report(q, done.handles.length > 1))
  }
  if (failed) {
    const n = round ? await noteFailedFinal(ctx.sessionDir, round) : MAX_FAILED_FINALS
    lines.unshift(
      n < MAX_FAILED_FINALS ? 'Fix what failed and render the final once more.' : SHOW_USER,
    )
  }
  return { ...done, summary: [done.summary, ...lines].join('\n').slice(0, 2000) }
}
