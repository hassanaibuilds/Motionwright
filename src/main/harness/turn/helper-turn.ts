import type { ChatBlock } from '@shared/chat-blocks'
import type { Session } from '@shared/sessions'
import type { ModelChoice } from '../../claude/models'
import { projectDir } from '../../project/paths'
import type { Batch } from './batch-prompt'
import { handoffText } from './handoff-text'
import { watchHandOver } from './hand-over'
import type { Watched } from './hand-over'
import { CHORE_TOOLS, HELPER } from './helper-prompt'
import { mayBeChore } from './helper-rules'
import type { StreamBlocks } from './stream-blocks'
import { turnContext } from './turn-context'
import type { TurnDeps } from './types'

/** The small model for chores (spec 102). */
export type Helper = {
  model: ModelChoice
  /** True only when the message is surely a chore. Never throws; a doubt or an error is false. */
  isChore: (text: string, signal: AbortSignal) => Promise<boolean>
}

type HelperTurn = {
  session: Session
  batch: Batch
  /** The user's message as the engine gets it. */
  prompt: string
  before: readonly ChatBlock[]
  turnId: string
  blocks: StreamBlocks
  signal: AbortSignal
  onStart: () => void
}

/**
 * Lets the helper do a chore in an engine session of its own, so the director's long memory is not read for
 * it. Returns how it ended, or undefined when the director must take the message: it is no chore, the helper
 * handed it over, or the helper failed.
 */
export async function helperTurn(
  deps: TurnDeps,
  t: HelperTurn,
): Promise<'done' | 'stopped' | undefined> {
  const helper = deps.helper?.()
  const { session, signal } = t
  if (!helper || !mayBeChore(session, t.batch, t.before)) return undefined
  if (!(await helper.isChore(t.batch.items[0]?.text ?? '', signal))) return undefined
  if (signal.aborted) return 'stopped'
  const { bearings } = await turnContext(deps, session)
  const mcp = await deps.tools.openTurn(session.id, t.turnId, signal, CHORE_TOOLS)
  const watched: Watched = { handedOver: false }
  let ended: 'done' | 'error' | undefined
  try {
    t.onStart()
    const events = deps.engineFor(session).runTurn({
      ...{ prompt: t.prompt, systemPrompt: HELPER, bearings, signal },
      ...{ transcript: handoffText(t.before), newEngineSessionId: deps.newId() },
      ...{ workingDir: projectDir(deps.sessionDir(session.id)), model: helper.model, errand: true },
      mcp: {
        ...{ serverName: mcp.serverName, url: mcp.url, token: mcp.token },
        allowedTools: mcp.allowedTools,
      },
    })
    for await (const e of watchHandOver(events, watched))
      if (e.type === 'done' || e.type === 'error') ended = e.type
      else await t.blocks.handle(e)
  } finally {
    await mcp.close()
  }
  if (signal.aborted) return 'stopped'
  return ended === 'done' && !watched.handedOver ? 'done' : undefined
}
