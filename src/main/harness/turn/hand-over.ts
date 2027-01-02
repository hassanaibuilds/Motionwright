import type { EngineEvent } from '@shared/engine'
import { HAND_OVER } from './helper-prompt'

export type Watched = { handedOver: boolean }

/**
 * Passes the helper's events on, but holds back text while it may still turn out to be `HAND_OVER`, so the
 * user never sees that word. After it nothing more is passed on.
 */
export async function* watchHandOver(
  events: AsyncIterable<EngineEvent>,
  out: Watched,
): AsyncGenerator<EngineEvent> {
  const held = new Map<string, EngineEvent[]>()
  const texts = new Map<string, string>()
  for await (const e of events) {
    if (out.handedOver) continue
    if (e.type === 'delta' && e.channel === 'text') {
      const text = (texts.get(e.key) ?? '') + e.text
      texts.set(e.key, text)
      const start = text.trimStart()
      if (start.startsWith(HAND_OVER)) {
        out.handedOver = true
        continue
      }
      if (HAND_OVER.startsWith(start)) {
        held.set(e.key, [...(held.get(e.key) ?? []), e])
        continue
      }
    }
    if ('key' in e) {
      yield* held.get(e.key) ?? []
      held.delete(e.key)
    }
    yield e
  }
}
