import type { ChatBlock } from '@shared/chat-blocks'
import { TRANSCRIPT_OMITTED, turnsOf } from './transcript'
import { blockLines } from './transcript-lines'

/** Characters of the newest turns, kept as they were. */
export const RECENT_MAX = 8_000
/** Characters of what the user said before those turns. */
export const EARLIER_MAX = 8_000

const fromUser = (b: ChatBlock): boolean =>
  (b.type === 'text' && b.role === 'user') || b.type === 'questions' || b.type === 'plan'

/** The newest entries that fit, oldest first; `whole` tells whether nothing was left out. */
function newest(texts: readonly string[], limit: number): { kept: string[]; whole: boolean } {
  const kept: string[] = []
  let size = 0
  for (const text of [...texts].reverse()) {
    if (size + text.length > limit) break
    kept.unshift(text)
    size += text.length + 1
  }
  return { kept, whole: kept.length === texts.length }
}

/**
 * The short form of a chat for a fresh start (spec 101): of the older turns what the user said, answered and
 * decided, in their own words; the newest turns whole. What is left out stays in the chat, where
 * `studio_search_chat` finds it.
 */
export function handoffText(blocks: readonly ChatBlock[]): string {
  const turns = turnsOf(blocks)
  const text = (t: readonly ChatBlock[]): string => t.flatMap(blockLines).join('\n')
  const recent = newest(turns.map(text), RECENT_MAX)
  // One very long newest turn: its end matters most.
  const tail = recent.kept.length ? recent.kept : [text(turns.at(-1) ?? []).slice(-RECENT_MAX)]
  const older = turns.slice(0, turns.length - recent.kept.length).flat()
  const words = newest(
    older.filter(fromUser).map((b) => blockLines(b).join('\n')),
    EARLIER_MAX,
  )
  return [
    ...(recent.whole ? [] : [TRANSCRIPT_OMITTED]),
    ...words.kept,
    ...(words.kept.length ? ['…(the newest messages, complete)'] : []),
    ...tail,
  ]
    .filter(Boolean)
    .join('\n')
}
