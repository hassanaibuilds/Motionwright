import { z } from 'zod'
import type { CheckStatus, QualityCheckId, QualityItem } from '@shared/quality'
import type { CreativeHost } from '../../verify/host'
import type { HyperframesTools } from '../../verify/modules'
import { renderEnv } from '../../tools/packs/video/render-args'
import { item, list } from '../item'

const Finding = z.object({
  code: z.string(),
  severity: z.string(),
  message: z.string(),
  fixHint: z.string().optional(),
  selector: z.string().optional(),
  text: z.string().optional(),
  time: z.number().optional(),
  times: z.array(z.number()).optional(),
  heldMs: z.number().optional(),
})
type Finding = z.infer<typeof Finding>
const Section = z.object({ findings: z.array(Finding) })
const Report = z.object({
  lint: Section,
  runtime: Section,
  layout: Section,
  motion: Section,
  contrast: Section,
  craft: Section,
  audio: Section,
  browserSkipped: z.boolean().optional(),
})

const FONT = /font(?!_size)/
const LAYOUT = new Set([
  'clipped_text',
  'text_box_overflow',
  'content_overlap',
  'text_occluded',
  'canvas_overflow',
  'container_overflow',
  'text_not_painted',
])
const READING = new Set(['contrast_aa_failure', 'text_below_floor', 'line_unread'])
/** A fault shorter than this is a passing moment of a move. */
const HELD_MS = 500

/** Which of our checks a finding of HyperFrames belongs to, and how bad it is. */
export function sortFinding(f: Finding): { check: QualityCheckId; status: CheckStatus } {
  const bad = f.severity === 'error'
  if (FONT.test(f.code)) return { check: 'fonts', status: bad ? 'failed' : 'look' }
  if (LAYOUT.has(f.code))
    return { check: 'layout', status: bad || (f.heldMs ?? 0) >= HELD_MS ? 'failed' : 'look' }
  if (READING.has(f.code)) return { check: 'reading', status: 'look' }
  if (f.code === 'outside_safe_zone') return { check: 'safe', status: 'look' }
  return bad ? { check: 'page', status: 'failed' } : { check: 'craft', status: 'look' }
}

const COVERED: readonly QualityCheckId[] = ['fonts', 'page', 'layout', 'reading', 'safe', 'craft']
const ORDER: readonly CheckStatus[] = ['failed', 'look', 'passed']

/** Groups every finding into one line per check; a check without findings passed. */
export function groupFindings(findings: readonly Finding[], offset = 0): QualityItem[] {
  return COVERED.map((check) => {
    const mine = findings
      .filter((f) => f.severity !== 'info')
      .map((f) => ({ f, ...sortFinding(f) }))
      .filter((x) => x.check === check)
    const status = ORDER.find((s) => mine.some((x) => x.status === s)) ?? 'passed'
    const worst = mine.filter((x) => x.status === status).map((x) => x.f)
    if (!worst.length) return item(check, 'passed', 'No problem found.')
    const said = worst.map((f) => (f.text ? `"${f.text.slice(0, 40)}": ${f.message}` : f.message))
    return item(check, status, list([...new Set(said.map((s) => s.slice(0, 160)))], 2), {
      ...(worst[0]?.fixHint ? { fix: worst[0].fixHint } : {}),
      at: worst
        .flatMap((f) => f.times?.slice(0, 1) ?? (f.time ? [f.time] : []))
        .map((t) => t + offset),
    })
  })
}

/** `hyperframes check` on one composition folder: about 10 seconds for a one-minute page. */
export async function hyperframesCheck(
  host: CreativeHost,
  o: { tools: HyperframesTools; dir: string; offset: number; signal: AbortSignal },
): Promise<QualityItem[]> {
  const args = ['check', o.dir, '--json', '--no-cache', '--budget', '90s', '--samples', '15']
  const r = await host.run(
    { file: process.execPath, args: [o.tools.script, ...args], env: renderEnv(o.tools) },
    { signal: o.signal },
  )
  const json = r.stdout.slice(r.stdout.indexOf('{'), r.stdout.lastIndexOf('}') + 1)
  let raw: unknown
  try {
    raw = JSON.parse(json)
  } catch {
    throw new Error('The page check gave an answer the app cannot read.')
  }
  const report = Report.safeParse(raw)
  if (!report.success) throw new Error('The page check gave an answer the app cannot read.')
  const { browserSkipped, ...sections } = report.data
  const items = groupFindings(
    Object.values(sections).flatMap((s) => s.findings),
    o.offset,
  )
  // Without a browser only the code was read, so nothing seen on the page may count as passed.
  return browserSkipped
    ? items.map((i) =>
        i.status === 'passed' ? item(i.check, 'not-measured', 'The page could not be opened.') : i,
      )
    : items
}
