import { dirname } from 'node:path'
import type { VideoTarget } from '@shared/design-targets'
import { ESTIMATED } from '../timeline/apply'
import { MAX_MOMENTS as TIMELINE_FRAMES, pickMoments } from '../timeline/moments'
import { postFrames } from '../tools/chat-frames'
import type { ToolContext } from '../tools/types'
import { frameTimes, makeContactSheet } from './contact-sheet'
import { clock, frameLabel, videoFrames } from './frames'
import type { CreativeHost } from './host'
import type { HyperframesTools } from './modules'
import type { Prepared } from './run-common'
import { versionTimes } from './version-times'

const FRAME_WIDTH = 320

/** Frames of a rendered version at the timeline's moments, and what the agent must know about them. */
export async function videoSheet(o: {
  ctx: ToolContext
  host: CreativeHost
  tools: HyperframesTools
  p: Prepared
  dir: string
  html: string
  video: string
  alpha: boolean
  target: VideoTarget
  /** How many frames without a timeline. */
  frames: number
  sheet: string
}): Promise<{ contactSheet: string; notes: string[] }> {
  const { ctx, host, tools, p, dir, html, video, alpha, target, sheet } = o
  const seconds = p.version.seconds ?? Number(/data-duration="([\d.]+)"/.exec(html)?.[1] ?? 1)
  const { times, problem } = await versionTimes(ctx, p, dir)
  const picked = times && pickMoments(times, TIMELINE_FRAMES)
  const drawn = await videoFrames({
    host,
    tools,
    video,
    width: FRAME_WIDTH,
    alpha,
    out: dirname(sheet),
    moments: picked?.shown ?? frameTimes(seconds, o.frames).map((t) => ({ seconds: t, label: '' })),
    signal: ctx.signal,
  })
  const cells = drawn.map((c) => ({ ...c, ...target.canvas }))
  const contactSheet = await makeContactSheet(host, {
    browser: tools.browser,
    cells,
    columns: Math.min(picked ? 6 : 4, cells.length),
    out: sheet,
    signal: ctx.signal,
  })
  await postFrames(ctx, {
    title: `Frames of ${p.output.title}`,
    caption: picked
      ? `${String(cells.length)} moments${picked.left.length ? `; ${picked.left.length} more not shown` : ''}.`
      : `${String(cells.length)} frames spread over ${clock(seconds)}; no timeline was used.`,
    files: cells.slice(0, 12).map((c) => ({ path: c.src, label: c.label })),
  }).catch(() => undefined)
  const notes = [
    ...(problem ? [`${problem} The frames are evenly spaced instead.`] : []),
    ...(picked || problem ? [] : ['There is no TIMELINE.json: the frames are evenly spaced.']),
    ...(times?.estimated ? [ESTIMATED] : []),
    ...(picked?.left.length
      ? [`Not shown (${picked.left.length}): ${picked.left.map(frameLabel).join('; ')}.`]
      : []),
  ]
  return { contactSheet, notes }
}
