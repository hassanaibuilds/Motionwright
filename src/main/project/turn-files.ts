import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ChatBlock } from '@shared/chat-blocks'
import type { ChatLog } from '../harness/ports'
import type { SessionStore } from '../sessions/store'
import { readRecord } from './record'
import { lostDecisions, lostDecisionsLine, missingFinished, missingLine } from './record-checks'
import { restoreDir } from './restore/repo'
import type { RestoreStore } from './restore/store'
import { recoverGoBack } from './go-back-open'
import { changesBlock, noticeLines } from './turn-notices'

/** The folder as the agent last knew it: after its last turn that did not fail. */
const SEEN = 'seen'
/** The folder after a failed turn; the agent may not have read that turn's notices. */
const ENDED = 'ended'
const DECISIONS = 'DECISIONS.md'

export const NO_POINT_NOTE =
  'The project files could not be saved before this turn, so "Go back" is not available for it.'

type Outcome = Extract<ChatBlock, { type: 'turn' }>['state']

export type TurnFilesDeps = {
  restore: Pick<RestoreStore, 'take' | 'diff' | 'readText'>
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
  /** Shows what the turn changed, with its "Go back", and the project rules it broke. */
  end: (sessionId: string, turnId: string, outcome: Outcome) => Promise<void>
  /** Ends a turn or a "Go back" that the app did not finish because it closed. */
  recover: (sessionId: string) => Promise<void>
}

export function createTurnFiles(deps: TurnFilesDeps): TurnFiles {
  const { restore, sessionDir } = deps
  /** Names the running turn, so a turn cut off by a closed app still gets its "Go back". */
  const openFile = (sessionId: string): string =>
    join(restoreDir(sessionDir(sessionId)), 'open-turn')
  /** Names the last turn that reached the agent and did not fail; notices count from there. */
  const toldFile = (sessionId: string): string => join(restoreDir(sessionDir(sessionId)), 'told')
  const read = (file: string) => readFile(file, 'utf8').catch(() => undefined)
  const stamp = () => ({ at: deps.now(), id: deps.newId() })

  const missing = async (dir: string) => missingFinished(dir, (await readRecord(dir)).info.finished)

  /** Tells the user about broken project rules; the agent reads the decisions line on its next turn. */
  const check = async (sessionId: string, turnId: string, changed: readonly string[]) => {
    const dir = sessionDir(sessionId)
    if (changed.includes(DECISIONS)) {
      const before = (await restore.readText(dir, turnId, DECISIONS)) ?? ''
      const lost = lostDecisions(before, (await readRecord(dir)).decisions)
      if (lost.length > 0) {
        const text = lostDecisionsLine(lost)
        await deps.chat.add(sessionId, { type: 'notice', ...stamp(), topic: 'project', text })
      }
    }
    if (changed.includes('PROJECT.json')) {
      const items = await missing(dir)
      if (items.length > 0)
        await deps.chat.add(sessionId, { type: 'note', ...stamp(), text: missingLine(items) })
    }
  }

  const end: TurnFiles['end'] = async (sessionId, turnId, outcome) => {
    try {
      const session = await deps.sessions.get(sessionId)
      if (!session) return // deleted: do not make its folder again
      if ((await read(openFile(sessionId))) !== turnId) return // `begin` failed: nothing was told
      const dir = sessionDir(sessionId)
      const now = outcome === 'failed' ? ENDED : SEEN
      await restore.take(dir, now, session.state.plan)
      const files = (await restore.diff(dir, turnId, now)) ?? []
      if (outcome !== 'failed') await writeFile(toldFile(sessionId), turnId)
      await rm(openFile(sessionId), { force: true })
      if (files.length === 0) return
      const { at, id } = stamp()
      await deps.chat.add(sessionId, changesBlock(at, id, turnId, 'turn', files))
      await check(
        sessionId,
        turnId,
        files.map((f) => f.path),
      )
    } catch (err) {
      deps.log('the changed project files could not be listed', err)
    }
  }
  const recover: TurnFiles['recover'] = async (sessionId) => {
    const turnId = await read(openFile(sessionId))
    if (turnId) await end(sessionId, turnId, 'failed')
    await recoverGoBack(deps, sessionId).catch((err: unknown) =>
      deps.log('a cut-off "Go back" could not be listed', err),
    )
  }
  return {
    end,
    recover,
    begin: async (sessionId, turnId, chat) => {
      try {
        const session = await deps.sessions.get(sessionId)
        if (!session) return []
        const dir = sessionDir(sessionId)
        await recover(sessionId)
        await restore.take(dir, turnId, session.state.plan)
        const changed = await restore.diff(dir, SEEN, turnId)
        // The first turn: later edits are measured from here, also when this turn fails.
        if (!changed) await restore.take(dir, SEEN, session.state.plan)
        const items = await missing(dir)
        const told = await read(toldFile(sessionId))
        await writeFile(openFile(sessionId), turnId)
        return [
          ...noticeLines(chat, changed ?? [], told),
          ...(items.length > 0 ? [missingLine(items)] : []),
        ]
      } catch (err) {
        deps.log('no restore point could be made', err)
        await deps.chat
          .add(sessionId, { type: 'note', ...stamp(), text: NO_POINT_NOTE })
          .catch(() => undefined)
        return noticeLines(chat, [], await read(toldFile(sessionId)))
      }
    },
  }
}
