import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { z } from 'zod'
import type { Size } from '@shared/design-targets'
import { dumpDomArgs } from '../../tools/packs/image-design/chrome-args'
import { writePageCopy } from '../../tools/packs/image-design/page-copy'
import type { CreativeHost } from '../../verify/host'
import type { HyperframesTools } from '../../verify/modules'
import { probeSource } from './probe-script'

const ScreenText = z.object({
  text: z.string(),
  /** Edges and size as shares of the frame. */
  x: z.number(),
  y: z.number(),
  r: z.number(),
  b: z.number(),
  size: z.number(),
  family: z.string(),
  spacing: z.number(),
  upper: z.boolean(),
})
export type ScreenText = z.infer<typeof ScreenText>
export type ScreenMoment = { at: number; texts: ScreenText[] }
const Probe = z.object({
  moments: z.array(z.object({ at: z.number(), texts: z.array(ScreenText) })),
  error: z.string(),
})

const ID = 'mw-film'
const GSAP_CDN = /https:\/\/cdn\.jsdelivr\.net\/npm\/(gsap@[\d.]+\/dist\/[\w.]+\.js)/g
/** The page's own scripts run, but only local files and nothing online. */
const CSP =
  "default-src 'none'; img-src file: data: blob:; media-src file: data:; style-src 'unsafe-inline' file:; font-src file: data:; script-src 'unsafe-inline' 'unsafe-eval' file:"
const MAX_LOOKS = 60

/** Evenly spread looks, about every second and a half. */
export const lookTimes = (seconds: number): number[] => {
  const n = Math.min(MAX_LOOKS, Math.max(6, Math.round(seconds / 1.5)))
  return Array.from({ length: n }, (_, i) => Math.round((((i + 0.5) * seconds) / n) * 100) / 100)
}

/** What text one composition shows over time. Text inside pictures and canvases is not seen. */
export async function probePage(
  host: CreativeHost,
  o: {
    tools: HyperframesTools
    dir: string
    canvas: Size
    seconds: number
    offset: number
    signal: AbortSignal
  },
): Promise<ScreenMoment[]> {
  const tmp = await mkdtemp(join(tmpdir(), 'mw-probe-'))
  try {
    const copy = await writePageCopy({
      source: join(o.dir, 'index.html'),
      workRoot: o.dir,
      tmpDir: tmp,
      name: 'page.html',
      csp: CSP,
    })
    if (!copy.ok) throw new Error(copy.error)
    // HyperFrames brings its own copy of GSAP, so the page works offline.
    const at = dirname(o.tools.script)
    const inDist = [at, join(at, '..', 'dist')].map((d) => join(d, 'vendor', 'npm'))
    const vendor = pathToFileURL(inDist.find((d) => existsSync(d)) ?? at).href
    const html = (await readFile(copy.file, 'utf8')).replace(GSAP_CDN, `${vendor}/$1`)
    await writeFile(copy.file, `${html}<script>${probeSource(ID, lookTimes(o.seconds))}</script>`)
    const args = dumpDomArgs({ page: copy.file, profileDir: join(tmp, 'p'), canvas: o.canvas })
    const r = await host.run({ file: o.tools.browser, args }, { signal: o.signal })
    const json = new RegExp(`<script[^>]*id="${ID}"[^>]*>([\\s\\S]*?)</script>`).exec(r.stdout)?.[1]
    if (!json) throw new Error('The page could not be read.')
    const probe = Probe.parse(JSON.parse(json))
    if (probe.error) throw new Error(`The page could not be read: ${probe.error}`)
    return probe.moments.map((m) => ({ at: m.at + o.offset, texts: m.texts }))
  } finally {
    await rm(tmp, { recursive: true, force: true })
  }
}
