import type { ChatBlock } from '@shared/chat-blocks'
import type { Session } from '@shared/sessions'
import type { ModelImage } from '../../engine/port'
import { projectDir } from '../../project/paths'
import { escapeTags } from '../../security/escape-tags'
import type { Batch } from './batch-prompt'
import { keepSent, shortBearings } from './bearings-sent'
import { handoffFor } from './handoff'
import { meanwhile } from './helper-rules'
import { runEngine } from './run-engine'
import type { EngineEnd } from './run-engine'
import type { SessionWriter } from './session-writer'
import type { StreamBlocks } from './stream-blocks'
import { blockLines } from './transcript-lines'
import { turnContext } from './turn-context'
import type { TurnDeps } from './types'

type DirectorTurn = {
  session: Session
  batch: Batch
  prompt: { text: string; images: ModelImage[] }
  before: readonly ChatBlock[]
  turnId: string
  blocks: StreamBlocks
  signal: AbortSignal
  onStart: () => void
  /** Saves the restore point; returns what the agent should know about the files. */
  begin: () => Promise<string[] | undefined>
}

/** What a helper already did for this very message before it handed it over. */
async function begunByHelper(deps: TurnDeps, t: DirectorTurn): Promise<string | undefined> {
  if (!deps.helper) return undefined
  const { blocks } = await deps.chat.read(t.session.id)
  const calls = blocks.slice(t.before.length).filter((b) => b.type === 'tool-call')
  if (!calls.length) return undefined
  return `<already_done>\nDone for the message below before you got it. Do not repeat it.\n${escapeTags(calls.flatMap(blockLines).join('\n'))}\n</already_done>`
}

/** A turn of the director: its own engine session, all its tools, and what happened since its last turn. */
export async function directorTurn(
  deps: TurnDeps,
  writer: SessionWriter,
  t: DirectorTurn,
): Promise<EngineEnd> {
  const { session, before, signal } = t
  const dir = deps.sessionDir(session.id)
  const done = await begunByHelper(deps, t)
  const { systemPrompt, parts, bearings } = await turnContext(deps, session, await t.begin())
  const handoff = await handoffFor(deps, session, t.batch, before)
  // A fresh start gets the whole chat in short form, with the helper's turns in it.
  const missed = handoff ? undefined : meanwhile(before)
  const endpoint = await deps.tools.openTurn(session.id, t.turnId, signal)
  try {
    const { serverName, url, token, allowedTools } = endpoint
    const end = await runEngine({
      ...{ session, before, writer, handoff, blocks: t.blocks, onStart: t.onStart },
      engine: deps.engineFor(session),
      input: {
        prompt: [missed, done, t.prompt.text].filter(Boolean).join('\n\n'),
        ...{ images: t.prompt.images, systemPrompt, bearings, signal },
        ...{ workingDir: projectDir(dir), mcp: { serverName, url, token, allowedTools } },
        model: deps.directorModel?.(),
      },
      shortBearings: await shortBearings(dir, session, parts),
      newId: deps.newId,
    })
    const now = end.outcome === 'done' ? await deps.sessions.get(session.id) : undefined
    await keepSent(dir, now?.engineSessionId, parts)
    return end
  } finally {
    await endpoint.close().catch(() => undefined)
  }
}
