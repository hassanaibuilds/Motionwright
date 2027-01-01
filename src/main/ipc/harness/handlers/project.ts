import type { GoBack } from '../../../project/go-back'
import { ensureProjectDir } from '../../../project/paths'
import type { SessionStore } from '../../../sessions/store'
import type { HarnessHandlers } from '../register'

export type ProjectHandlerDeps = {
  goBack: GoBack
  sessions: Pick<SessionStore, 'get'>
  sessionDir: (sessionId: string) => string
  openFolder: (path: string) => Promise<void>
}

/** Spec 066: "Go back" and "Open project folder". */
export const projectHandlers = (
  deps: ProjectHandlerDeps,
): Pick<HarnessHandlers, 'project:restore' | 'project:openFolder'> => ({
  'project:restore': async ({ sessionId, turnId }) => ({
    changed: await deps.goBack(sessionId, turnId),
  }),
  'project:openFolder': async ({ sessionId }) => {
    if (!(await deps.sessions.get(sessionId))) throw new Error('This session does not exist.')
    await deps.openFolder(await ensureProjectDir(deps.sessionDir(sessionId)))
  },
})
