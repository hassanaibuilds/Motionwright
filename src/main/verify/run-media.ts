import { readFile } from 'node:fs/promises'
import { dirname } from 'node:path'
import type { VideoTarget } from '@shared/design-targets'
import { RESULT_SUMMARY_MAX } from '@shared/tools/manifest'
import type { ToolOutcome } from '@shared/tools/manifest'
import type { VerifyFinding } from '@shared/verify'
import { checkAlphaBackground } from './checks/alpha-background'
import { checkBrand } from './checks/brand'
import { checkSvg } from './checks/svg'
import { checkTiming } from './checks/timing'
import { withReview } from '@shared/quality'
import type { Quality } from '@shared/quality'
import { judgeVersion } from '../quality/after-render'
import { report } from '../quality/report'
import { readResult } from '../review/store'
import { LOGO_PREVIEW_SIZES, contactSheetPath, makeContactSheet } from './contact-sheet'
import type { CreativeHost } from './host'
import { hyperframesTools, requireModule } from './modules'
import { brandSources, prepare, runPass, versionFiles } from './run-common'
import type { VerifyRequest } from './run-common'
import { sessionKit } from './session-kit'
import { videoSheet } from './video-sheet'

const missing = (error: string): ToolOutcome => ({
  status: 'error',
  error,
  fix: 'Ask the user to install it in Setup, then verify again.',
})

const say = (f: VerifyFinding): string =>
  `- [${f.code}] ${f.message}${f.fix ? ` Fix: ${f.fix}` : ''}`.slice(0, 300)

/**
 * Video (video_verify): the same checks as the quality gate, as advice for a draft; a final shows its saved
 * result. Adds the brand kit, the target's limits and a sheet of frames to look at.
 */
export async function verifyVideo(
  req: VerifyRequest & { frames: number },
  target: VideoTarget,
  host: CreativeHost,
): Promise<ToolOutcome> {
  const prepared = await prepare(req)
  if (!prepared.ok) return prepared.outcome
  const { p } = prepared
  const tools = await hyperframesTools(req.ctx.modulePath)
  if (!tools.ok) return missing(tools.error)
  const { ctx } = req
  const ref = { sessionId: ctx.session.id, outputId: p.output.id, versionId: p.version.id }
  const handles = [{ outputId: ref.outputId, versionId: ref.versionId }]
  const index = p.sources.find((s) => s.endsWith('index.html')) ?? p.sources[0]!
  const dir = dirname(index)
  const html = await readFile(index, 'utf8').catch(() => '')
  const kit = await sessionKit(ctx)
  const video = versionFiles(ctx, p, /\.(mp4|mov|webm)$/i)[0]
  // A .webm/.mov version is a transparent render (S5): the opaque-background expectation does not apply.
  const alpha = video !== undefined && /\.(mov|webm)$/i.test(video)
  const findings = [
    ...checkTiming(html, target),
    ...(alpha ? checkAlphaBackground(html) : []),
    ...(kit ? checkBrand(await brandSources(p.sources, dir), kit) : []),
  ]
  const judgeNow = async (): Promise<Quality> => {
    const final = p.version.stage === 'final'
    const q = await judgeVersion(host, ctx, ref, final)
    // A final is never "Passed" here without its review.
    return final ? withReview(q, undefined) : q
  }
  const quality = (await readResult(ctx.outputs, ref)) ?? (await judgeNow())
  const sheet = contactSheetPath(ctx.sessionDir, p.output.id, p.version.id)
  const look = {
    ctx,
    host,
    tools: tools.tools,
    p,
    dir,
    html,
    alpha,
    target,
    frames: req.frames,
    sheet,
  }
  const seen: { contactSheet?: string; notes: string[] } = video
    ? await videoSheet({ ...look, video }).catch((e: unknown) => {
        if (ctx.signal.aborted) throw e
        return { notes: [`No frames: ${e instanceof Error ? e.message : String(e)}`] }
      })
    : { notes: ['This version has no video file.'] }
  const summary = [report(quality), ...findings.map(say), ...seen.notes].join('\n')
  return {
    status: 'ok',
    summary: summary.slice(0, RESULT_SUMMARY_MAX),
    handles,
    ...(seen.contactSheet ? { preview: seen.contactSheet } : {}),
  }
}

/** Logo (logo_verify): SVG checks on every SVG of the version, kit palette when applied, small-size sheet. */
export async function verifyLogo(req: VerifyRequest, host: CreativeHost): Promise<ToolOutcome> {
  const prepared = await prepare(req)
  if (!prepared.ok) return prepared.outcome
  const { p } = prepared
  const browser = await requireModule(req.ctx.modulePath, 'browser')
  if (!browser.ok) return missing(browser.error)
  const { ctx } = req
  return runPass(req, p, async (sheet) => {
    const files = versionFiles(ctx, p, /\.svg$/i)
    const kit = await sessionKit(ctx)
    const findings: VerifyFinding[] = []
    for (const file of files) {
      const text = await readFile(file, 'utf8').catch(() => '')
      const name = file.split(/[\\/]/).at(-1)!
      findings.push(...checkSvg(text, name))
      if (kit)
        findings.push(
          ...checkBrand([{ file: name, text }], kit).filter((f) => f.code === 'off-palette'),
        )
    }
    if (!files[0]) return { findings }
    const cells = LOGO_PREVIEW_SIZES.map((size) => ({
      src: files[0]!,
      label: `${size} px`,
      width: size,
      height: size,
    }))
    const contactSheet = await makeContactSheet(host, {
      browser: browser.path,
      cells,
      columns: cells.length,
      out: sheet,
      signal: ctx.signal,
    })
    return { findings, contactSheet }
  })
}
