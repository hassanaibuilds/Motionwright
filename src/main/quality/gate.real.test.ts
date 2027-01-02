import { execFileSync } from 'node:child_process'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import { VIDEO_TARGETS } from '@shared/design-targets'
import type { QualityCheckId } from '@shared/quality'
import { createVideoRenderRunner } from '../tools/packs/video/runner'
import { hyperframesTools } from '../verify/modules'
import { processHost } from '../verify/process'
import {
  REAL,
  realFfmpeg,
  realModulePath,
  realRunContext,
  realToolContext,
  writeAt,
} from '../verify/testing/real-tools'
import { formatItem, readFormat } from './format'
import type { Film } from './film'
import { pageItems } from './page/items'
import { pictureItems } from './picture/items'
import { readPicture } from './picture/read'
import { levelSound, measureLoudness, onTarget } from './sound/loudness'
import { readQuality } from './store'

const signal = new AbortController().signal
const canvas = VIDEO_TARGETS['square-video'].canvas
const GSAP = 'https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js'
const page = (
  body: string,
  script = '',
  css = '',
): string => `<!doctype html><html><head><meta charset="UTF-8">
<style>html,body{margin:0;width:1080px;height:1080px;overflow:hidden;background:#101018}#root{position:relative;width:1080px;height:1080px}
h1{position:absolute;left:140px;top:420px;width:800px;margin:0;color:#fff;font:700 90px Arial,sans-serif}${css}</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="3" data-width="1080" data-height="1080">${body}</div>
<script src="${GSAP}"></script><script>const tl = gsap.timeline({ paused: true });
tl.fromTo("h1", { x: 0 }, { x: 60, duration: 3, ease: "none" }, 0);${script}
window.__timelines = window.__timelines || {}; window.__timelines["main"] = tl; tl.seek(0);</script></body></html>`
const TITLE =
  '<h1 id="title" class="clip" data-start="0" data-duration="3" data-track-index="0">Calm water</h1>'

const PAGES: [QualityCheckId, string][] = [
  ['fonts', page(TITLE, '', 'h1{font-family:"Zorbly Display"}')],
  ['page', page(`${TITLE}<img id="i" src="assets/missing.png" width="200" height="200">`)],
  ['page', page(TITLE, 'nothingHere.go();')],
  [
    'layout',
    page(TITLE.replace('Calm water', 'Calmwaterwithoutend'), '', 'h1{width:400px;overflow:hidden}'),
  ],
  [
    'redraw',
    page(TITLE, 'document.getElementById("title").style.top = Math.random() * 800 + "px";'),
  ],
]

/** R&D test 1 in small: each blocking check fails on a broken example and passes on a clean one. */
describe.skipIf(!REAL)('the gate with the real programs', () => {
  const tools = async () => {
    const found = await hyperframesTools(realModulePath)
    if (!found.ok) throw new Error(found.error)
    return found.tools
  }
  const check = async (html: string) => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-gate-'))
    await writeAt(dir, 'index.html', html)
    const film = { pages: [{ dir, seconds: 3, offset: 0 }], version: {} } as unknown as Film
    const deps = { host: processHost, tools: await tools(), signal, now: () => new Date() }
    const items = await pageItems(deps, film, { canvas, empty: false, ms: 100_000 })
    return Object.fromEntries(items.map((i) => [i.check, i]))
  }
  const clip = async (filter: string, sound?: string): Promise<string> => {
    const file = join(await mkdtemp(join(tmpdir(), 'mw-clip-')), 'clip.mp4')
    const audio = sound ? ['-f', 'lavfi', '-i', sound, '-shortest'] : []
    const source = ['-f', 'lavfi', '-i', `testsrc2=s=540x540:r=30:d=6`]
    const args = ['-v', 'error', '-y', ...source, ...audio, '-vf', filter, '-pix_fmt', 'yuv420p']
    execFileSync(realFfmpeg(), [...args, file])
    return file
  }
  const picture = async (filter: string) => {
    const { ffmpeg, ffprobe } = await tools()
    const video = await clip(filter)
    const format = await readFormat(processHost, { ffprobe, video, signal })
    const p = await readPicture(processHost, { ...format, ffmpeg, video, signal })
    return Object.fromEntries(pictureItems(p, undefined).map((i) => [i.check, i.status]))
  }

  it.concurrent('passes a clean page', { timeout: 120_000 }, async ({ expect }) => {
    const items = await check(page(TITLE))
    for (const id of ['fonts', 'page', 'layout', 'redraw', 'facts', 'headline-place'])
      expect(items[id], JSON.stringify(items[id])).toMatchObject({ status: 'passed' })
  })
  it.concurrent.each(PAGES)(
    'fails a page with broken %s',
    { timeout: 120_000 },
    async (id, html) => {
      const items = await check(html)
      if (items[id]?.status !== 'failed') throw new Error(JSON.stringify(items, null, 1))
    },
  )

  it('judges the picture', { timeout: 60_000 }, async ({ expect }) => {
    const black = "drawbox=c=black:t=fill:enable='between(t,2,3.5)'"
    const flash = "drawbox=c=white:t=fill:enable='between(t,2,4)*lt(mod(t,0.2),0.1)'"
    expect(await picture('null')).toMatchObject({ blank: 'passed', flashes: 'passed' })
    expect(await picture(black)).toMatchObject({ blank: 'failed' })
    expect(await picture(flash)).toMatchObject({ flashes: 'failed' })
  })

  it(
    'corrects the loudness without touching the picture',
    { timeout: 60_000 },
    async ({ expect }) => {
      const { ffmpeg, ffprobe } = await tools()
      const video = await clip('null', 'sine=f=330:d=6,volume=0.1')
      const pictures = (): string =>
        execFileSync(ffmpeg, [
          '-v',
          'error',
          '-i',
          video,
          '-map',
          '0:v',
          '-c',
          'copy',
          '-f',
          'md5',
          '-',
        ]).toString()
      const before = pictures()
      expect(await levelSound(processHost, { ffmpeg, video, signal })).toBe(true)
      const after = await measureLoudness(processHost, { ffmpeg, video, signal })
      expect(after && onTarget(after), JSON.stringify(after)).toBe(true)
      expect(pictures()).toBe(before)
      const format = await readFormat(processHost, { ffprobe, video, signal })
      const want = { target: undefined, final: true }
      expect(formatItem(format, { ...want, seconds: 6 }).status).toBe('passed')
      expect(formatItem(format, { ...want, seconds: 7 }).status).toBe('failed')
    },
  )

  it(
    'runs by itself after a final render and saves the result',
    { timeout: 170_000 },
    async ({ expect }) => {
      const t = await realToolContext()
      const root = join(t.sessionDir, 'work', 'video', 'calm')
      await writeAt(root, 'index.html', page(TITLE))
      await writeAt(root, 'composition.json', '{"target":"square-video"}')
      const payload = {
        sessionId: t.session.id,
        name: 'calm',
        title: 'Calm',
        stage: 'final' as const,
        target: 'square-video' as const,
      }
      const ctx = realRunContext(t, { kind: 'video.render', lane: 'render', payload })
      const done = await createVideoRenderRunner(processHost).run(payload, ctx)
      const ref = { sessionId: t.session.id, ...done.handles[0]! }
      const q = await readQuality(t.outputs, ref)
      expect(done.summary).toContain('Quality of v1')
      expect(
        q?.items.filter((i) => i.status === 'failed'),
        JSON.stringify(q),
      ).toEqual([])
      expect(q?.items.filter((i) => i.status === 'not-measured').map((i) => i.check)).toEqual([
        'other-frames',
      ])
    },
  )
})
