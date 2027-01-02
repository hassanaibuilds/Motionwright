import type { ChatBlock } from '@shared/chat-blocks'
import type { Session } from '@shared/sessions'
import { escapeTags } from '../../security/escape-tags'
import type { Batch } from './batch-prompt'
import { blockLines } from './transcript-lines'

/** A chore is short; a longer message holds wishes. */
export const CHORE_MAX = 300
const MEANWHILE_MAX = 6_000

/** A questions or plan card still waits: what the user writes now is probably the answer. */
const cardOpen = (chat: readonly ChatBlock[]): boolean => {
  const card = chat.findLast((b) => b.type === 'questions' || b.type === 'plan')
  return card?.type === 'questions' ? !card.answers : card?.type === 'plan' ? !card.decision : false
}

const isDirectorTurn = (b: ChatBlock): boolean => b.type === 'turn' && !b.helper

/**
 * Whether a message may be a chore at all (spec 102), decided without a model: one short message of the user
 * without pictures or mentions, in a chat where the director has worked and its last turn ended well.
 */
export function mayBeChore(session: Session, batch: Batch, before: readonly ChatBlock[]): boolean {
  const [item, ...more] = batch.items
  if (!item || more.length > 0 || batch.retry) return false
  if (item.source !== 'user' || item.mode === 'interrupt') return false
  if (item.imageIds?.length || item.mentions?.length) return false
  const text = item.text.trim()
  if (!text || text.length > CHORE_MAX || /https?:\/\//i.test(text)) return false
  const last = before.findLast(isDirectorTurn)
  if (!session.engineSessionId || last?.type !== 'turn' || last.state !== 'done') return false
  return !cardOpen(before)
}

/** When the director last worked; a helper's turn in between does not keep its cache alive. */
export const lastDirectorTurn = (before: readonly ChatBlock[]): number | undefined => {
  const last = before.findLast(isDirectorTurn)
  return last?.type === 'turn' ? last.endedAt : undefined
}

/** What was said and done since the director's last turn, which its own memory does not hold. */
export function meanwhile(before: readonly ChatBlock[]): string | undefined {
  const since = before.slice(before.findLastIndex(isDirectorTurn) + 1)
  if (!since.some((b) => b.type === 'turn' && b.helper)) return undefined
  const text = since.flatMap(blockLines).join('\n').slice(-MEANWHILE_MAX)
  return `<meanwhile>\nSince your last turn a helper answered small requests in this chat. Know this; do not do it again or mention the helper.\n${escapeTags(text)}\n</meanwhile>`
}
