import { describe, expect, it } from 'vitest'
import type { EngineEvent } from '@shared/engine'
import { modelFor } from '../../claude/models'
import { buildKit } from '../compose/e2e-kit'
import { watchHandOver } from './hand-over'
import { CHORE_TOOLS } from './helper-prompt'
import { createSorter } from './sort-message'

const delta = (text: string, key = 'k'): EngineEvent => ({
  ...{ type: 'delta', channel: 'text', key, text },
})
async function pass(events: EngineEvent[]) {
  const out = { handedOver: false }
  const from = async function* () {
    yield* events
  }
  const seen: EngineEvent[] = []
  for await (const e of watchHandOver(from(), out)) seen.push(e)
  return { ...out, text: seen.flatMap((e) => (e.type === 'delta' ? [e.text] : [])).join('') }
}

describe('the hand-over word', () => {
  it('is never shown, also when it comes in pieces', async () => {
    const r = await pass([delta('HAND'), delta('_OV'), delta('ER'), delta(' because')])
    expect(r).toEqual({ handedOver: true, text: '' })
  })

  it('does not swallow an answer that only begins like it', async () => {
    const r = await pass([delta('HA'), delta('LLO there'), delta('H', 'b')])
    expect(r.text).toBe('HALLO there')
    const short = await pass([delta('H', 'b'), { type: 'block-end', key: 'b' }])
    expect(short).toEqual({ handedOver: false, text: 'H' })
  })
})

describe('the sorter', () => {
  const model = modelFor('balanced', 'sort')
  const ask = (stdout: string, ok = true) => {
    if (!model) throw new Error('no model')
    const run = async () => (ok ? { ok, stdout } : { ok: false as const, error: 'x' })
    const sorter = createSorter({ claudePath: async () => '/c', env: () => ({}), model, run })
    return sorter('hi', new AbortController().signal)
  }
  it('takes only a clear yes', async () => {
    expect(await ask('CHORE\n')).toBe(true)
    for (const no of ['CREATE', 'CHORE or CREATE', '', 'chore?']) expect(await ask(no)).toBe(false)
    expect(await ask('CHORE', false)).toBe(false)
  })
})

describe('the tools of a helper', () => {
  it('all exist in the app, and nothing that makes or changes content is among them', async () => {
    const { harness } = await buildKit([])
    const names = harness.tools.platform.catalog.manifests().map((m) => m.name)
    expect(CHORE_TOOLS.filter((t) => !names.includes(t))).toEqual([])
    expect(CHORE_TOOLS.join(' ')).not.toMatch(
      /write|render|voiceover|music|create|update|image|logo|video|research|terminal|tools_|plan/,
    )
    await harness.stop()
  })
})
