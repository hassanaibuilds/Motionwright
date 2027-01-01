import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ChatBlock } from '@shared/chat-blocks'
import { MAX_LISTED_CHANGES } from '@shared/project'
import type { FileChange } from '@shared/project'
import type { ChatLog } from '../harness/ports'
import type { SessionStore } from '../sessions/store'
import { restoreDir } from './restore/repo'
import type { RestoreStore } from './restore/store'

/** The folder as the agent last knew it: after its last turn that did not fail. */
const SEEN = 'seen'
/** The folder after a failed turn; the agent may not have read that turn's notices. */
const ENDED = 'ended'
/** Names in one notice line. */
const NAMED = 50

export const NO_POINT_NOTE =
  'The project files could not be saved before this turn, so "Go back" is not available for it.'

type Outcome = Extract<ChatBlock, { type: 'turn' }>['state']

export type TurnFilesDeps = {
  restore: Pick<RestoreStore, 'take' | 'diff'>
  sessionDir: (sessionId: string) => string
  sessions: Pick<SessionStore, 'get'>
  chat: Pick<ChatLog, 'add'>
  now: () => number
  newId: () => string
  log: (message: string, error?: unknown) => void
}

/** The project files around each turn (spec 066). Nothing here ever fails a turn. */
export type TurnFiles = {
  /** Saves the restore point of a turn; returns what the agent should know about the files. */
  begin: (sessionId: string, turnId: string, chat: readonly ChatBlock[]) => Promise<string[]>
  /** Shows what the turn changed, with its "Go back". */
  end: (sessionId: string, turnId: string, outcome: Outcome) => Promise<void>
  /** Ends a turn the app did not finish because it closed. */
  recover: (sessionId: string) => Promise<void>
}

const names = (files: readonly FileChange[]): string => {
  const more = files.length > NAMED ? ` and ${files.length - NAMED} more` : ''
  const list = files.slice(0, NAMED).map((f) => `${f.path} (${f.change})`)
  return list.join(', ') + more
}

/** True when the user pressed "Go back" after the last turn that did not fail. */
const wentBack = (chat: readonly ChatBlock[]): boolean => {
  const last = chat.findLastIndex((b) => b.type === 'turn' && b.state !== 'failed')
  return chat.slice(last + 1).some((b) => b.type === 'changes' && b.source === 'go-back')
}

const noticeLines = (changed: readonly FileChange[], back: boolean): string[] => [
  ...(back
    ? [
        'The user pressed "Go back": files and plan were put back to an earlier moment. What you remember about them may be wrong. Read them again before you work.',
      ]
    : []),
  ...(changed.length > 0
    ? [
        `Changed since your last turn, not by you (${back ? 'by "Go back", ' : ''}by the user or by a finished job): ${names(changed)}. Read these files before you edit them and keep the user's changes.`,
      ]
    : []),
]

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

export function createTurnFiles(deps: TurnFilesDeps): TurnFiles {
  const { restore, sessionDir } = deps
  /** Names the running turn, so a turn cut off by a closed app still gets its "Go back". */
  const openFile = (sessionId: string): string =>
    join(restoreDir(sessionDir(sessionId)), 'open-turn')

  const end: TurnFiles['end'] = async (sessionId, turnId, outcome) => {
    try {
      const session = await deps.sessions.get(sessionId)
      if (!session) return // deleted: do not make its folder again
      const dir = sessionDir(sessionId)
      const now = outcome === 'failed' ? ENDED : SEEN
      await restore.take(dir, now, session.state.plan)
      const files = await restore.diff(dir, turnId, now)
      if (files?.length)
        await deps.chat.add(
          sessionId,
          changesBlock(deps.now(), deps.newId(), turnId, 'turn', files),
        )
      await rm(openFile(sessionId), { force: true })
    } catch (err) {
      deps.log('the changed project files could not be listed', err)
    }
  }
  const recover: TurnFiles['recover'] = async (sessionId) => {
    const turnId = await readFile(openFile(sessionId), 'utf8').catch(() => undefined)
    if (turnId) await end(sessionId, turnId, 'failed')
  }
  return {
    end,
    recover,
    begin: async (sessionId, turnId, chat) => {
      const back = wentBack(chat)
      try {
        const session = await deps.sessions.get(sessionId)
        if (!session) return []
        const dir = sessionDir(sessionId)
        await recover(sessionId)
        await restore.take(dir, turnId, session.state.plan)
        await writeFile(openFile(sessionId), turnId)
        return noticeLines((await restore.diff(dir, SEEN, turnId)) ?? [], back)
      } catch (err) {
        deps.log('no restore point could be made', err)
        await deps.chat
          .add(sessionId, { type: 'note', at: deps.now(), id: deps.newId(), text: NO_POINT_NOTE })
          .catch(() => undefined)
        return noticeLines([], back)
      }
    },
  }
}
