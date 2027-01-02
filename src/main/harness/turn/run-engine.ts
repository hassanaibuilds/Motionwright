import type { ChatBlock } from '@shared/chat-blocks'
import type { EngineEvent, EngineFailure } from '@shared/engine'
import type { Engine, EngineTurnInput } from '../../engine/port'
import type { Session } from '@shared/sessions'
import type { TurnOutcome } from './end-status'
import type { SessionWriter } from './session-writer'
import type { StreamBlocks } from './stream-blocks'
import type { Handoff } from './handoff'
import { transcriptOf } from './transcript'

type Terminal = Extract<EngineEvent, { type: 'done' | 'error' }>
type Ids = Pick<EngineTurnInput, 'engineSessionId' | 'newEngineSessionId' | 'transcript'>

export type EngineEnd = { outcome: TurnOutcome; error?: string; failure?: EngineFailure }

export type EngineRun = {
  session: Session
  engine: Engine
  /** The turn input without session ids or transcript. */
  input: Omit<EngineTurnInput, keyof Ids>
  /** The chat before this turn's messages (for a transcript). */
  before: readonly ChatBlock[]
  blocks: StreamBlocks
  writer: SessionWriter
  newId: () => string
  /** Set when this turn starts a new engine session with a short memory (spec 101). */
  handoff?: Handoff
  /** Sent instead of the full bearings while the saved engine session goes on (spec 102). */
  shortBearings?: string
  /** Called right before the engine starts (the session counts as running from then on). */
  onStart: () => void
}

const transcript = (before: readonly ChatBlock[]): string | undefined =>
  transcriptOf(before) || undefined

/** Runs one engine turn into the chat blocks; returns its terminal event (a missing one is `failed`). */
async function drive(engine: Engine, input: EngineTurnInput, blocks: StreamBlocks) {
  let last: Terminal | undefined
  for await (const e of engine.runTurn(input)) {
    if (e.type === 'done' || e.type === 'error') last = e
    else await blocks.handle(e)
  }
  const fallback: Terminal = { type: 'error', message: 'The engine stopped without an answer.' }
  return last ?? fallback
}

/**
 * Runs the engine for one turn with the chat context rules (spec 047 AC-22, AC-38..AC-40): continue the
 * saved engine session; else make an id, save it first and start it; an engine without resume gets the
 * transcript instead. With a `handoff` the long session is left and a new one starts from it. A lost session is rebuilt once under a new saved id with the transcript.
 */
export async function runEngine(r: EngineRun): Promise<EngineEnd> {
  const { session, engine, writer } = r
  const resume = engine.capabilities.resume
  const fresh = async (): Promise<string> => {
    const id = r.newId()
    await writer.update(session.id, { engineSessionId: id, engineContext: undefined })
    return id
  }
  let input = r.input
  let ids: Ids
  if (resume && r.handoff) {
    const { prompt, images, transcript } = r.handoff
    ids = { newEngineSessionId: await fresh(), transcript }
    input = {
      ...input,
      prompt: [prompt, input.prompt].filter(Boolean).join('\n\n'),
      images: [...(input.images ?? []), ...images],
    }
  } else
    ids = !resume
      ? { transcript: transcript(r.before) }
      : session.engineSessionId
        ? { engineSessionId: session.engineSessionId }
        : { newEngineSessionId: await fresh() }
  // Known again when this turn ends well: an unfinished turn keeps its session (spec 101).
  if (session.engineContext !== undefined && ids.engineSessionId)
    await writer.update(session.id, { engineContext: undefined })
  r.onStart()
  for (let attempt = 0; ; attempt++) {
    const short = ids.engineSessionId ? r.shortBearings : undefined
    const last = await drive(
      engine,
      { ...input, ...ids, ...(short === undefined ? {} : { bearings: short }) },
      r.blocks,
    )
    if (last.type === 'done') {
      const current = ids.engineSessionId ?? ids.newEngineSessionId
      const id = last.engineSessionId
      const engineContext = last.usage?.contextTokens
      const moved = resume && id !== undefined && id !== current
      if (moved || engineContext !== undefined)
        await writer.update(session.id, { ...(moved && { engineSessionId: id }), engineContext })
      return { outcome: 'done' }
    }
    if (r.input.signal.aborted || last.code === 'cancelled') return { outcome: 'stopped' }
    if (last.code === 'session-lost' && resume && attempt === 0) {
      ids = { newEngineSessionId: await fresh(), transcript: transcript(r.before) }
      continue
    }
    return {
      outcome: 'failed',
      error: last.message,
      ...(last.failure ? { failure: last.failure } : {}),
    }
  }
}
