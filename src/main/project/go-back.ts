import { TERMINAL_JOB_STATUSES } from '@shared/jobs'
import type { FileChange } from '@shared/project'
import type { ChatLog, JobQueue } from '../harness/ports'
import type { AutoRetry } from '../harness/turn/auto-retry'
import type { TurnRunnerService } from '../harness/turn/types'
import type { SessionStore } from '../sessions/store'
import type { RestoreStore } from './restore/store'
import { closeGoBack, openGoBack, recoverGoBack } from './go-back-open'
import { changesBlock } from './turn-notices'

export const JOB_ACTIVE =
  'A job of this chat is not finished. Wait for it or stop it, then go back.'
export const WAITING_TO_RETRY = 'This chat is waiting to carry on. Cancel the wait, then go back.'

export type GoBackDeps = {
  restore: Pick<RestoreStore, 'restore' | 'take' | 'diff'>
  sessionDir: (sessionId: string) => string
  sessions: Pick<SessionStore, 'get' | 'update'>
  jobs: Pick<JobQueue, 'list'>
  runner: Pick<TurnRunnerService, 'hold'>
  autoRetry: Pick<AutoRetry, 'has'>
  chat: Pick<ChatLog, 'add'>
  now: () => number
  newId: () => string
}

export type GoBack = (sessionId: string, pointId: string) => Promise<FileChange[]>

/**
 * "Go back" (spec 066): puts the project files and the plan back to a restore point while nothing else of
 * the chat runs. The state before it is saved first and named in the new chat block, so it can be undone.
 * Rendered outputs, their versions and the chat stay.
 */
export const createGoBack =
  (deps: GoBackDeps): GoBack =>
  (sessionId, pointId) =>
    deps.runner.hold(sessionId, async () => {
      const session = await deps.sessions.get(sessionId)
      if (!session) throw new Error('This session does not exist.')
      const jobs = await deps.jobs.list({ sessionId })
      if (jobs.some((j) => !TERMINAL_JOB_STATUSES.includes(j.status))) throw new Error(JOB_ACTIVE)
      if (deps.autoRetry.has(sessionId)) throw new Error(WAITING_TO_RETRY)
      const safetyId = deps.newId()
      const { plan: before } = session.state
      const dir = deps.sessionDir(sessionId)
      await recoverGoBack(deps, sessionId) // one that was cut off before keeps its own Undo
      await openGoBack(dir, safetyId)
      try {
        const { changed, kept, plan } = await deps.restore.restore(dir, pointId, safetyId, before)
        await deps.sessions.update(sessionId, (s) => ({ state: { ...s.state, plan } }))
        const stamp = () => ({ at: deps.now(), id: deps.newId() })
        if (changed.length > 0 || JSON.stringify(plan) !== JSON.stringify(before)) {
          const { at, id } = stamp()
          await deps.chat.add(sessionId, changesBlock(at, id, safetyId, 'go-back', changed))
        }
        if (kept.length > 0) {
          const text = `These files could not be put back and were left as they are: ${kept.join(', ')}`
          await deps.chat.add(sessionId, { type: 'note', ...stamp(), text })
        }
        await closeGoBack(dir)
        return changed
      } catch (err) {
        await recoverGoBack(deps, sessionId).catch(() => undefined)
        throw err
      }
    })
