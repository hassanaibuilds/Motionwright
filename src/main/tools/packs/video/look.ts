import { join } from 'node:path'
import type { z } from 'zod'
import { VIDEO_TARGETS } from '@shared/design-targets'
import type { ToolOutcome } from '@shared/tools/manifest'
import { applyTimeline, ESTIMATED } from '../../../timeline/apply'
import { pickMoments } from '../../../timeline/moments'
import type { Moment } from '../../../timeline/moments'
import { frameTimes, makeContactSheet } from '../../../verify/contact-sheet'
import { clock, frameLabel, pageFrames, videoFrames } from '../../../verify/frames'
import type { CreativeHost } from '../../../verify/host'
import { hyperframesTools } from '../../../verify/modules'
import { workDir } from '../../../verify/workspace'
import { postFrames } from '../../chat-frames'
import { defineTool } from '../../types'
import type { ToolContext, ToolDefinition } from '../../types'
import { VIEWS, VideoLookInput } from './look-input'
import { videoLook } from './look-manifest'
import { secondsOf } from './runner'
import { segmentRoot } from './segments'
import { composition } from './tools'

type Input = z.infer<typeof VideoLookInput>

const bad = (error: string, fix: string): ToolOutcome => ({ status: 'error', error, fix })

async function renderedFile(ctx: ToolContext, r: NonNullable<Input['rendered']>) {
  const o = await ctx.outputs.get(ctx.session.id, r.outputId)
  const version = o?.versions.find((v) => v.id === (r.versionId ?? o.current))
  const rel = version?.files.find((f) => /\.(mp4|mov|webm)$/i.test(f))
  return rel ? ctx.outputs.absolutePath(ctx.session.id, r.outputId, rel) : undefined
}

/** The moments for a view, and the ones that did not fit. */
async function choose(input: Input, ctx: ToolContext, dir: string, root: string) {
  const times = await applyTimeline({
    root,
    dir,
    segment: input.segment,
    sessionId: ctx.session.id,
    outputs: ctx.outputs,
  })
  const seconds = times?.seconds ?? (await secondsOf(dir)) ?? 1
  const estimated = times?.estimated ?? false
  const { max } = VIEWS[input.view]
  const even = (from: number, to: number, n: number): Moment[] =>
    frameTimes(to - from, n).map((t) => ({ seconds: from + t, label: '' }))
  if (input.view === 'strip')
    return {
      shown: even(input.from ?? 0, Math.min(input.to ?? seconds, seconds), max),
      left: [],
      estimated,
    }
  if (input.at) {
    const all = input.at.map((a): Moment => {
      if (typeof a === 'number') return { seconds: Math.min(a, seconds), label: '' }
      const event = times?.events.find((e) => e.id === a)
      if (!event) throw new Error(`There is no event "${a}" in TIMELINE.json.`)
      return { seconds: Math.min((event.until ?? event.at) + 0.3, seconds), label: a }
    })
    return { shown: all.slice(0, max), left: all.slice(max), estimated }
  }
  if (times) return { ...pickMoments(times, max), estimated }
  return { shown: even(0, seconds, Math.min(max, 12)), left: [], evenly: true, estimated }
}

async function look(input: Input, ctx: ToolContext, host: CreativeHost): Promise<ToolOutcome> {
  const meta = await composition(ctx, input.name, input.segment)
  if (!meta) return bad(`work/video/${input.name} has no composition.`, 'Call video_write first.')
  const found = await hyperframesTools(ctx.modulePath)
  if (!found.ok) return bad(found.error, 'Ask the user to install it in Setup, then look again.')
  const { tools } = found
  const root = workDir(ctx.sessionDir, 'video', input.name)
  const dir = segmentRoot(root, input.segment)
  const out = join(ctx.sessionDir, 'verify', 'look', input.name)
  const { canvas } = VIDEO_TARGETS[meta.target]
  const view = VIEWS[input.view]
  const video = input.rendered && (await renderedFile(ctx, input.rendered))
  if (input.rendered && !video) return bad('That rendered video is not there.', 'Check the ids.')
  const { shown, left, evenly, estimated } = {
    evenly: false,
    ...(await choose(input, ctx, dir, root)),
  }
  const common = { host, tools, moments: shown, out, signal: ctx.signal }
  const width = view.cell || canvas.width
  const drawn = video
    ? await videoFrames({ ...common, video, width, alpha: !/\.mp4$/i.test(video) })
    : await pageFrames({ ...common, dir })
  const cells = drawn.map((c) => ({ ...c, ...canvas }))
  const sheet = view.cell
    ? await makeContactSheet(host, {
        browser: tools.browser,
        cells,
        columns: Math.min(view.columns, cells.length),
        cell: view.cell,
        out: join(out, 'sheet.png'),
        signal: ctx.signal,
      })
    : (cells[0]?.src ?? '')
  const title = `${input.name}: ${input.view === 'overview' ? 'the moments that matter' : input.view}`
  await postFrames(ctx, {
    title,
    files: cells.slice(0, 12).map((c) => ({ path: c.src, label: c.label })),
  }).catch(() => undefined)
  const lines = [
    `${video ? 'Rendered video' : 'Page, not rendered'}. ${shown.map(frameLabel).join('; ')}.`,
    ...(evenly ? ['There is no TIMELINE.json, so the frames are evenly spaced.'] : []),
    ...(estimated ? [ESTIMATED] : []),
    ...(left.length
      ? [
          `Not shown (${left.length}): ${left.map((m) => `${clock(m.seconds)} ${m.label}`).join('; ')}.`,
        ]
      : []),
  ]
  return { status: 'ok', summary: lines.join('\n').slice(0, 2000), handles: [], preview: sheet }
}

export const videoLookTool = (host: CreativeHost): ToolDefinition =>
  defineTool({
    manifest: videoLook,
    input: VideoLookInput,
    run: async (input, ctx) => {
      try {
        return await look(input, ctx, host)
      } catch (e) {
        if (ctx.signal.aborted) throw e
        return bad(
          (e instanceof Error ? e.message : String(e)).slice(0, 1900),
          'Fix what is named above, then look again.',
        )
      }
    },
  })
