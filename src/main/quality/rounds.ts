import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { z } from 'zod'

/** A failed final may be fixed and rendered once more; then the user decides (ADR 0035). */
export const MAX_FAILED_FINALS = 2
const Rounds = z.record(z.string(), z.number().int().min(0))

/** Failed finals per video since the user's last message; `resetVerifyBudgets` removes it. */
export const roundsFile = (sessionDir: string): string => join(sessionDir, 'verify', 'rounds.json')
export const roundKey = (name: string, segment?: number): string =>
  segment === undefined ? name : `${name}/${String(segment)}`

/** Graphics over footage have no work name of their own. */
export const brollRound = (title: string): string => `broll: ${title}`

async function load(sessionDir: string): Promise<z.infer<typeof Rounds>> {
  const text = await readFile(roundsFile(sessionDir), 'utf8').catch(() => '{}')
  try {
    return Rounds.parse(JSON.parse(text))
  } catch {
    return {}
  }
}

export const failedFinals = async (sessionDir: string, key: string): Promise<number> =>
  (await load(sessionDir))[key] ?? 0

/** Counts one failed final and returns how many there are now. */
export async function noteFailedFinal(sessionDir: string, key: string): Promise<number> {
  const rounds = await load(sessionDir)
  const n = (rounds[key] ?? 0) + 1
  await mkdir(dirname(roundsFile(sessionDir)), { recursive: true })
  await writeFile(roundsFile(sessionDir), JSON.stringify({ ...rounds, [key]: n }))
  return n
}

/** Why no further final may be rendered now; undefined when one may. */
export const finalRefused = async (sessionDir: string, key: string): Promise<string | undefined> =>
  (await failedFinals(sessionDir, key)) >= MAX_FAILED_FINALS
    ? 'This final did not pass twice since the user last wrote.'
    : undefined
export const SHOW_USER =
  'Show the user the video as it is, marked "Not passed", with the reasons in plain words, and ask how to go on.'
