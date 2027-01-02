import { createHash } from 'node:crypto'
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import type { Session } from '@shared/sessions'
import type { BearingsPart } from './bearings'

/** What the engine session of this chat was last told, as hashes. */
export const BEARINGS_SENT_FILE = 'bearings-sent.json'
/** Above this Claude Code may shorten its own memory, and then the earlier text is gone. */
const SAFE_CONTEXT = 100_000

const Sent = z.object({ engineSessionId: z.string(), parts: z.record(z.string(), z.string()) })

/** News of this turn: always sent, never called unchanged. */
const NEWS = 'notices'

const hash = (text: string): string => createHash('sha256').update(text).digest('hex').slice(0, 16)
const fileOf = (sessionDir: string): string => join(sessionDir, BEARINGS_SENT_FILE)

/**
 * The bearings without the parts this engine session already has word for word (spec 102): those are named
 * instead. Undefined when everything must be sent: a new or unknown session, or a very long memory.
 */
export async function shortBearings(
  sessionDir: string,
  session: Pick<Session, 'engineSessionId' | 'engineContext'>,
  parts: readonly BearingsPart[],
): Promise<string | undefined> {
  if (!session.engineSessionId || (session.engineContext ?? Infinity) > SAFE_CONTEXT)
    return undefined
  let sent: z.infer<typeof Sent>
  try {
    sent = Sent.parse(JSON.parse(await readFile(fileOf(sessionDir), 'utf8')))
  } catch {
    return undefined
  }
  if (sent.engineSessionId !== session.engineSessionId) return undefined
  const same = parts.filter((p) => p.name !== NEWS && sent.parts[p.name] === hash(p.text))
  const gone = Object.keys(sent.parts).filter((n) => n !== NEWS && !parts.some((p) => p.name === n))
  if (!same.length) return undefined
  return [
    ...parts.filter((p) => !same.includes(p)).map((p) => p.text),
    `Unchanged since your last turn, still true: ${same.map((p) => p.name).join(', ')}.`,
    ...(gone.length ? [`No longer there: ${gone.join(', ')}.`] : []),
  ].join('\n\n')
}

/** Remembers what was sent, after a turn that ended well; else forgets it, so the next turn gets everything. */
export async function keepSent(
  sessionDir: string,
  engineSessionId: string | undefined,
  parts: readonly BearingsPart[],
): Promise<void> {
  const file = fileOf(sessionDir)
  const all = Object.fromEntries(parts.map((p) => [p.name, hash(p.text)]))
  const work = engineSessionId
    ? writeFile(file, JSON.stringify({ engineSessionId, parts: all }))
    : rm(file, { force: true })
  await work.catch(() => undefined) // the chat folder may be gone; then there is no next turn
}
