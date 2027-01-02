import type { ChatBlock } from '@shared/chat-blocks'
import { MAX_LISTED_CHANGES } from '@shared/project'
import type { FileChange } from '@shared/project'

/** Names in one notice line. */
const NAMED = 50

const names = (files: readonly FileChange[]): string => {
  const more = files.length > NAMED ? ` and ${files.length - NAMED} more` : ''
  const list = files.slice(0, NAMED).map((f) => `${f.path} (${f.change})`)
  return list.join(', ') + more
}

/**
 * What the agent should know first: blocks added after turn `told`, the last one that reached it and did
 * not fail (a "Go back", a broken project rule), then files changed since then.
 */
export const noticeLines = (
  chat: readonly ChatBlock[],
  changed: readonly FileChange[],
  told: string | undefined,
): string[] => {
  const last = chat.findLastIndex((b) => b.type === 'turn' && b.id === told)
  const since = chat.slice(last + 1)
  const back = since.some((b) => b.type === 'changes' && b.source === 'go-back')
  return [
    ...(back
      ? [
          'The user pressed "Go back": files and plan were put back to an earlier moment. What you remember about them may be wrong. Read them again before you work.',
        ]
      : []),
    ...since.flatMap((b) => (b.type === 'notice' && b.topic === 'project' ? [b.text] : [])),
    ...(changed.length > 0
      ? [
          `Changed since your last complete turn (${back ? 'by "Go back", ' : ''}by the user, a finished job or a turn that failed): ${names(changed)}. Read these files before you edit them and keep the user's changes.`,
        ]
      : []),
  ]
}

/** The `changes` chat block of a turn or a "Go back". */
export const changesBlock = (
  at: number,
  id: string,
  pointId: string,
  source: 'turn' | 'go-back',
  files: readonly FileChange[],
): Extract<ChatBlock, { type: 'changes' }> => ({
  type: 'changes',
  at,
  id,
  pointId,
  source,
  files: files.slice(0, MAX_LISTED_CHANGES),
  total: files.length,
})
