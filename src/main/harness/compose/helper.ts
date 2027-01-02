import { modelFor } from '../../claude/models'
import { childEnv } from '../../claude/probe'
import { createSorter } from '../turn/sort-message'
import type { TurnDeps } from '../turn/types'
import type { HarnessDeps } from './types'

/** The helper for chores on the user's own `claude`; undefined when the setting gives it no model (spec 102). */
export const liveHelper =
  (deps: Pick<HarnessDeps, 'settings' | 'engineSetup'>): NonNullable<TurnDeps['helper']> =>
  () => {
    const use = deps.settings.current().claudeUse
    const model = modelFor(use, 'chore')
    const sort = modelFor(use, 'sort')
    if (!model || !sort) return undefined
    const claudePath = async (): Promise<string | undefined> => {
      const status = await deps.engineSetup.getStatus()
      return status.state === 'ready' ? status.path : undefined
    }
    return { model, isChore: createSorter({ claudePath, env: () => childEnv(), model: sort }) }
  }
