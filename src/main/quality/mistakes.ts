import { appendFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'
import { QualityCheckId } from '@shared/quality'

/** Problems the gate let through, counted per check. Stays on this computer. */
const Misses = z.object({
  counts: z.record(z.string(), z.number().int()),
  list: z.array(
    z.object({ at: z.string(), check: z.string(), words: z.string(), outputId: z.string() }),
  ),
})
export type Misses = z.infer<typeof Misses>
export const MissedCheck = z.union([QualityCheckId, z.literal('none')])

export const missesFile = (dataDir: string): string => join(dataDir, 'quality-misses.json')

export async function readMisses(dataDir: string): Promise<Misses> {
  const text = await readFile(missesFile(dataDir), 'utf8').catch(() => undefined)
  return text ? Misses.parse(JSON.parse(text)) : { counts: {}, list: [] }
}

/** Saves the user's words in the project's LESSONS.md and counts the check that should have seen it. */
export async function noteMistake(o: {
  sessionDir: string
  dataDir: string
  now: Date
  check: z.infer<typeof MissedCheck>
  words: string
  rule: string
  outputId: string
}): Promise<number> {
  const day = o.now.toISOString().slice(0, 10)
  const flat = (s: string): string => s.replace(/\s+/g, ' ').trim()
  const lessons = join(o.sessionDir, 'work', 'LESSONS.md')
  await mkdir(dirname(lessons), { recursive: true })
  await appendFile(lessons, `- ${day}: "${flat(o.words)}" → ${flat(o.rule)}\n`)
  const misses = await readMisses(o.dataDir)
  const n = (misses.counts[o.check] ?? 0) + 1
  const entry = { at: o.now.toISOString(), check: o.check, words: o.words, outputId: o.outputId }
  await writeFile(
    missesFile(o.dataDir),
    JSON.stringify(
      { counts: { ...misses.counts, [o.check]: n }, list: [...misses.list, entry] },
      null,
      2,
    ),
  )
  return n
}
