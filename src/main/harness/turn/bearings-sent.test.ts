import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createFakeEngine } from '../../engine/fake'
import { keepSent, shortBearings } from './bearings-sent'
import { createRunnerRig } from './test-setup'

const parts = (direction: string, notice?: string) => [
  { name: 'DIRECTION.md', text: `DIRECTION.md:\n${direction}` },
  { name: 'DECISIONS.md', text: 'DECISIONS.md:\nno cards' },
  ...(notice ? [{ name: 'notices', text: notice }] : []),
]
const session = { engineSessionId: 'e1', engineContext: 20_000 }

describe('bearings: only what changed (spec 102)', () => {
  it('sends changed parts whole and names the others', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-sent-'))
    expect(await shortBearings(dir, session, parts('a'))).toBeUndefined()
    await keepSent(dir, 'e1', parts('a'))
    const short = await shortBearings(dir, session, parts('b'))
    expect(short).toContain('DIRECTION.md:\nb')
    expect(short).not.toContain('no cards')
    expect(short).toMatch(/Unchanged.*DECISIONS\.md/)
  })

  it('always sends the news and says what is gone', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-sent-'))
    await keepSent(dir, 'e1', [...parts('a', 'You changed x'), { name: 'memory', text: 'm' }])
    const short = await shortBearings(dir, session, parts('a', 'You changed x'))
    expect(short).toContain('You changed x')
    expect(short).toContain('No longer there: memory.')
  })

  it('sends everything to another or a very long engine session, and after a turn that failed', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-sent-'))
    await keepSent(dir, 'e1', parts('a'))
    const ask = (s: object) => shortBearings(dir, { ...session, ...s }, parts('a'))
    expect(await ask({ engineSessionId: 'e2' })).toBeUndefined()
    expect(await ask({ engineContext: 150_000 })).toBeUndefined()
    expect(await ask({ engineContext: undefined })).toBeUndefined()
    expect(await ask({})).toBeDefined()
    await keepSent(dir, undefined, parts('a'))
    expect(await ask({})).toBeUndefined()
  })

  it('runs through real turns, and a lost session gets everything again', async () => {
    const engine = createFakeEngine(
      (t, i) =>
        i === 2 && t.engineSessionId
          ? [{ fail: 'lost', code: 'session-lost' }]
          : [{ stream: 'ok' }],
      { usage: { contextTokens: 9_000 } },
    )
    const rig = await createRunnerRig(() => engine)
    const s = await rig.newSession()
    for (const text of ['one', 'two', 'three']) {
      await rig.runner.send(s.id, { text }, 'queue')
      await rig.runner.idle(s.id)
    }
    const [first, second, lost, again] = engine.turns.map((t) => t.bearings)
    expect(first).toContain('DECISIONS.md:')
    expect(second).toContain('Unchanged since your last turn')
    expect(second).not.toContain('DECISIONS.md:')
    expect(lost).toBe(second)
    expect(again).toContain('DECISIONS.md:')
  })
})
