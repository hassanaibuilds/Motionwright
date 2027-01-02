import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ChatLog } from '../harness/ports'
import type { SessionStore } from '../sessions/store'
import { restoreDir } from './restore/repo'
import type { RestoreStore } from './restore/store'
import { changesBlock } from './turn-notices'

export const CUT_OFF_NOTE =
  '"Go back" did not finish, so the project files may be a mix. Press Undo above to get them as they were, or go back again.'

/** Names the safety point of a running "Go back", so one that was cut off can still be undone. */
const file = (sessionDir: string): string => join(restoreDir(sessionDir), 'open-go-back')

export const openGoBack = async (sessionDir: string, safetyId: string): Promise<void> => {
  await mkdir(restoreDir(sessionDir), { recursive: true })
  await writeFile(file(sessionDir), safetyId)
}
export const closeGoBack = (sessionDir: string): Promise<void> =>
  rm(file(sessionDir), { force: true })

export type CutOffDeps = {
  restore: Pick<RestoreStore, 'take' | 'diff'>
  sessionDir: (sessionId: string) => string
  sessions: Pick<SessionStore, 'get'>
  chat: Pick<ChatLog, 'add'>
  now: () => number
  newId: () => string
}

/** Gives a "Go back" that failed or was cut off its chat block with Undo. Does nothing otherwise. */
export async function recoverGoBack(deps: CutOffDeps, sessionId: string): Promise<void> {
  const dir = deps.sessionDir(sessionId)
  const safetyId = await readFile(file(dir), 'utf8').catch(() => undefined)
  if (safetyId === undefined) return
  const session = await deps.sessions.get(sessionId)
  if (!session) return
  await deps.restore.take(dir, 'ended', session.state.plan)
  const files = (await deps.restore.diff(dir, safetyId, 'ended').catch(() => undefined)) ?? []
  const stamp = () => ({ at: deps.now(), id: deps.newId() })
  if (files.length > 0) {
    const { at, id } = stamp()
    await deps.chat.add(sessionId, changesBlock(at, id, safetyId, 'go-back', files))
    await deps.chat.add(sessionId, { type: 'note', ...stamp(), text: CUT_OFF_NOTE })
  }
  await closeGoBack(dir)
}
