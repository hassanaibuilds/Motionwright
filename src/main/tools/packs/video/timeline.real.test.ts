import { execFileSync } from 'node:child_process'
import { readFile, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { processHost } from '../../../verify/process'
import {
  REAL,
  pngSize,
  realFfmpeg,
  realRunContext,
  realToolContext,
  writeAt,
} from '../../../verify/testing/real-tools'
import { runTool } from '../../../verify/testing/run-tool'
import { workDir } from '../../../verify/workspace'
import { createVideoPack } from '.'
import { createVideoRenderRunner } from './runner'

/** Black at first; the second scene is a white clip that starts when the voice says "now". */
const PAGE = `<!doctype html><html><head><meta charset="UTF-8"><style>html,body{margin:0;width:1080px;height:1080px;background:#000}#b{position:absolute;inset:0;background:#fff}</style></head>
<body><div id="root" data-composition-id="main" data-start="0" data-duration="1" data-width="1080" data-height="1080">
<div id="a" class="clip" data-scene="one" data-track-index="0"></div><div id="b" class="clip" data-scene="two" data-track-index="1"></div></div>
<script src="timeline.js"></script><script>window.__timelines = window.__timelines || {}; window.__timelines["main"] = (function(){ var t = 0; return { duration: function(){ return window.filmSeconds }, time: function(v){ if (v !== undefined) t = v; return t }, seek: function(v){ t = v }, pause: function(){}, paused: function(){ return true } } })();</script>
</body></html>`

/** Real programs, see real-tools.ts. R&D test 10: a new voice moves the picture with the word. */
it.skipIf(!REAL)('times a real render by the voice', { timeout: 170_000 }, async () => {
  const t = await realToolContext()
  const pack = createVideoPack(processHost)
  const root = workDir(t.sessionDir, 'video', 'spoken')
  await writeAt(root, 'index.html', PAGE)
  await writeAt(root, 'composition.json', '{"target":"square-video"}')
  const brightness = (video: string, at: number): number =>
    execFileSync(realFfmpeg(), [
      '-v',
      'error',
      '-ss',
      String(at),
      '-i',
      video,
      '-frames:v',
      '1',
      '-vf',
      'scale=1:1',
      '-f',
      'rawvideo',
      '-pix_fmt',
      'gray',
      '-',
    ])[0] ?? -1
  for (const now of [0.6, 1.2]) {
    const words = [
      { text: 'wait', start: 0, end: now },
      { text: 'now', start: now, end: 2 },
    ]
    const source = join(t.sessionDir, 'timings.json')
    await writeFile(source, JSON.stringify({ seconds: 2, sentences: [], words, precision: 'word' }))
    const voice = await t.outputs.create({
      sessionId: t.session.id,
      kind: 'audio',
      title: 'Voice',
      files: [source],
    })
    const timeline = {
      voice: { outputId: voice.id, versionId: 'v1' },
      scenes: [
        { id: 'one', start: 0 },
        { id: 'two', start: { phrase: 'now' } },
      ],
      events: [{ id: 'white', scene: 'two', kind: 'transition', at: { phrase: 'now' } }],
    }
    await writeAt(root, 'TIMELINE.json', JSON.stringify(timeline))
    const seen = await runTool(pack, 'video_look', { name: 'spoken' }, t)
    expect(seen).toMatchObject({ status: 'ok', summary: expect.stringContaining('before white') })
    const sheet = seen.status === 'ok' ? (seen.preview ?? '') : ''
    expect(pngSize(await readFile(sheet)).width).toBeGreaterThan(1000)
    expect((await stat(sheet)).size).toBeGreaterThan(1000)
    const payload = {
      sessionId: t.session.id,
      name: 'spoken',
      title: 'Spoken',
      stage: 'draft' as const,
      target: 'square-video' as const,
    }
    await createVideoRenderRunner(processHost).run(
      payload,
      realRunContext(t, { kind: 'video.render', lane: 'render', payload }),
    )
    const video = t.outputs.added.at(-1)?.files[0] ?? ''
    expect(brightness(video, now - 0.1)).toBeLessThan(30)
    expect(brightness(video, now + 0.1)).toBeGreaterThan(220)
  }
})
