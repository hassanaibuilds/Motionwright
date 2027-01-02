import { describe, expect, it } from 'vitest'
import { buildKit } from './e2e-kit'

describe('the effort setting (spec 102)', () => {
  it('is medium by default, and a change counts from the next message of the same chat', async () => {
    const kit = await buildKit([{ stream: 'ok' }])
    const id = await kit.create('make a poster about tea')
    await kit.harness.runner.idle(id)
    await kit.settings.update({ claudeEffort: 'high' })
    await kit.send(id, 'make the whole poster calmer, and explain why')
    await kit.harness.runner.idle(id)
    const { turns } = kit.fake
    expect(turns.map((t) => t.model?.effort)).toEqual(['medium', 'high'])
    expect(turns[1]?.engineSessionId).toBe(turns[0]?.newEngineSessionId)
  })
})
