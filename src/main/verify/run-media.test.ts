import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { BrandKit } from '@shared/brand-kit'
import { DESIGN_TARGETS, VIDEO_TARGETS } from '@shared/design-targets'
import { verifyLogo, verifyVideo } from './run'
import { fakeToolContext } from './testing/fake-context'
import { chromeWithLayout, fakeHost } from './testing/fake-host'
import { savedKit } from './testing/fixtures'

const yt = DESIGN_TARGETS['youtube-thumbnail']
const lintClean = (call: { args: string[] }) =>
  call.args.includes('lint') ? { code: 0, stdout: '{"findings":[]}', stderr: '' } : undefined

/** A video output whose v1 records `work/video/launch/index.html` as its source. */
async function videoSetup(html: string, kit?: BrandKit) {
  const ctx = await fakeToolContext(kit ? { state: { brandKitId: kit.id }, kits: [kit] } : {})
  const root = join(ctx.sessionDir, 'work', 'video', 'launch')
  await mkdir(root, { recursive: true })
  await writeFile(join(root, 'index.html'), html)
  const out = await ctx.outputs.create({
    sessionId: ctx.session.id,
    kind: 'video',
    title: 'Launch',
    files: ['/r/draft.mp4'],
    meta: { seconds: 90, source: ['work/video/launch/index.html'] },
  })
  const host = fakeHost(
    async (call) => lintClean(call) ?? chromeWithLayout({ canvas: yt.canvas, boxes: [] })(call),
  )
  return { ctx, outputId: out.id, host }
}

/** A logo output whose v1 is `logo.svg` with `svg` as content. */
async function logoSetup(svg: string, kit?: BrandKit) {
  const ctx = await fakeToolContext(kit ? { state: { brandKitId: kit.id }, kits: [kit] } : {})
  const dir = join(ctx.sessionDir, 'work', 'logo', 'acme')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'logo.svg'), svg)
  const out = await ctx.outputs.create({
    sessionId: ctx.session.id,
    kind: 'logo',
    title: 'Acme logo',
    files: [join(dir, 'logo.svg')],
    meta: { source: ['work/logo/acme/logo.svg'] },
  })
  ctx.outputs.absolutePath = (_s, _o, rel) => join(dir, rel.replace(/^v\d+\//, ''))
  return { ctx, outputId: out.id }
}

const story = VIDEO_TARGETS['instagram-story-video']
const comp = (style = '') =>
  `<style>${style}</style><div id="root" data-composition-id="main" data-duration="90" data-width="1080" data-height="1920"></div>`

describe('AC-37 verify orchestration: video and logo', () => {
  it('video: the quality checks, timing checks and ffmpeg keyframes in one sheet', async () => {
    const { ctx, outputId, host } = await videoSetup(comp())
    const o = await verifyVideo({ ctx, outputId, frames: 4 }, story, host)
    expect(o.status === 'ok' && o.summary).toContain('[timing-bounds]')
    expect(host.calls.some((c) => c.args.includes('check'))).toBe(true)
    const grabs = host.calls.filter((c) => c.file === '/fake/ffmpeg' && c.args.includes('-ss'))
    const times = new Set(grabs.map((c) => c.args[c.args.indexOf('-ss') + 1]))
    expect(times.size).toBe(4)
  })
  it('video: brand check on the composition sources only when a kit is applied', async () => {
    const html = comp('h1{color:#00ff00;font-family:Poppins}')
    const branded = await videoSetup(html, savedKit())
    const o1 = await verifyVideo(
      { ctx: branded.ctx, outputId: branded.outputId, frames: 4 },
      story,
      branded.host,
    )
    expect(o1.status === 'ok' && o1.summary).toContain('[off-palette]')
    const plain = await videoSetup(html)
    const o2 = await verifyVideo(
      { ctx: plain.ctx, outputId: plain.outputId, frames: 4 },
      story,
      plain.host,
    )
    expect(o2.status === 'ok' && o2.summary).not.toContain('[off-palette]')
  })
  it('logo: svg checks on the version files and a small-size sheet', async () => {
    const { ctx, outputId } = await logoSetup(
      '<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>',
    )
    const o = await verifyLogo(
      { ctx, outputId },
      fakeHost(chromeWithLayout({ canvas: yt.canvas, boxes: [] })),
    )
    expect(o.status === 'ok' && o.summary).toContain('[svg-unsafe]')
  })
  it('logo: fills outside the kit palette are flagged', async () => {
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect fill="#00ff00" width="10" height="10"/></svg>'
    const { ctx, outputId } = await logoSetup(svg, savedKit())
    const o = await verifyLogo(
      { ctx, outputId },
      fakeHost(chromeWithLayout({ canvas: yt.canvas, boxes: [] })),
    )
    expect(o.status === 'ok' && o.summary).toContain('[off-palette]')
  })
})

describe('timeline in video_verify (spec 068)', () => {
  const film = (ids: number) => ({
    seconds: 90,
    scenes: [{ id: 'all', start: 0 }],
    events: Array.from({ length: ids }, (_, i) => ({
      id: `show-${String(i)}`,
      scene: 'all',
      kind: 'reveal',
      at: 1 + i * 2,
    })),
    parts: [
      { segment: 1, start: 0, end: 30 },
      { segment: 2, start: 30, end: 90 },
    ],
  })
  async function joined(timeline: string) {
    const { ctx, host } = await videoSetup(comp())
    const root = join(ctx.sessionDir, 'work', 'video', 'launch')
    await mkdir(join(root, 'segments', '1'), { recursive: true })
    await writeFile(join(root, 'segments', '1', 'index.html'), comp())
    await writeFile(join(root, 'TIMELINE.json'), timeline)
    const out = await ctx.outputs.create({
      sessionId: ctx.session.id,
      kind: 'video',
      title: 'Joined',
      files: ['/r/joined-final.mp4'],
      meta: {
        seconds: 90,
        note: 'joined final',
        source: [1, 2].map((n) => `work/video/launch/segments/${String(n)}/index.html`),
      },
    })
    const o = await verifyVideo({ ctx, outputId: out.id, frames: 4 }, story, host)
    return o.status === 'ok' ? o.summary : o
  }

  it('shows moments of the whole joined film and names what is left out', async () => {
    expect(await joined(JSON.stringify(film(30)))).toMatch(/Not shown \(\d+\): .*0:5\d\.\d show-/)
  })

  it('says when the timeline is broken or missing', async () => {
    expect(await joined('{')).toContain('not valid JSON')
    const { ctx, outputId, host } = await videoSetup(comp())
    const o = await verifyVideo({ ctx, outputId, frames: 4 }, story, host)
    expect(o.status === 'ok' && o.summary).toContain('There is no TIMELINE.json')
  })
})
