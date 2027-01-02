import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'

const Entry = z.object({
  at: z.iso.datetime(),
  /** `missed`: the user found what the reviewer did not. `wanted`: the user wants what was marked wrong. */
  kind: z.enum(['missed', 'wanted']),
  words: z.string(),
  outputId: z.string(),
  versionId: z.string(),
})
export type Disagreement = z.infer<typeof Entry>

export const disagreementsFile = (dataDir: string): string =>
  join(dataDir, 'review-disagreements.json')

export async function readDisagreements(dataDir: string): Promise<Disagreement[]> {
  const text = await readFile(disagreementsFile(dataDir), 'utf8').catch(() => '[]')
  try {
    return z.array(Entry).parse(JSON.parse(text))
  } catch {
    return []
  }
}

/** Where the user and the reviewer saw it differently. Stays on this computer (spec 070, blind spots). */
export async function noteDisagreement(dataDir: string, entry: Disagreement): Promise<void> {
  const all = await readDisagreements(dataDir)
  await writeFile(disagreementsFile(dataDir), JSON.stringify([...all, entry], null, 2))
}
