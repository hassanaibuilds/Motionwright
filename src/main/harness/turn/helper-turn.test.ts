import { describe, expect, it } from 'vitest'
import { modelFor } from '../../claude/models'
import { createFakeEngine } from '../../engine/fake'
import type { FakeStep } from '../../engine/fake'
import { CHORE_TOOLS, HAND_OVER } from './helper-prompt'
import { CHORE_MAX } from './helper-rules'
import { createRunnerRig } from './test-setup'
import type { TurnDeps } from './types'

const model = { model: 'haiku', effort: 'medium', fallback: 'sonnet' } as const

/** A chat with one good director turn; `chore` messages are sorted as chores. */
async function chat(helperSays: FakeStep[], extra: Partial<TurnDeps> = {}) {
  const engine = createFakeEngine((t) => (t.errand ? helperSays : [{ stream: 'Director here.' }]), {
    usage: { contextTokens: 9_000 },
  })
  const asked: string[] = []
  const rig = await createRunnerRig(() => engine, {
    directorModel: () => modelFor('balanced', 'direct'),
    helper: () => ({
      model,
      isChore: async (text) => (asked.push(text), text.startsWith('chore')),
    }),
    ...extra,
  })
  const s = await rig.newSession()
  const say = async (text: string, mode: 'queue' | 'interrupt' = 'queue', more: object = {}) => {
    await rig.runner.send(s.id, { text, ...more }, mode)
    await rig.runner.idle(s.id)
  }
  await say('make a film')
  const shown = () =>
    rig.chat.blocks(s.id).flatMap((b) => (b.type === 'text' && b.role === 'agent' ? [b.text] : []))
  return { ...{ engine, rig, s, say, asked, shown }, last: () => engine.turns.at(-1) }
}

describe('the helper for chores (spec 102)', () => {
  it('does a chore on the small model, read only, and leaves the director alone', async () => {
    const c = await chat([{ stream: 'Cancelled.' }])
    const before = await c.rig.sessions.get(c.s.id)
    await c.say('chore: cancel the render')
    expect(c.engine.turns).toHaveLength(2)
    expect(c.last()).toMatchObject({ errand: true, model: { model: 'haiku' } })
    expect(c.last()?.engineSessionId).toBeUndefined()
    expect(c.last()?.transcript).toContain('make a film')
    expect(c.rig.tools.only.at(-1)).toEqual(CHORE_TOOLS)
    const after = await c.rig.sessions.get(c.s.id)
    expect(after?.engineSessionId).toBe(before?.engineSessionId)
    expect(after?.engineContext).toBe(before?.engineContext)
    expect(after?.status).toBe('done')
    expect(c.rig.chat.blocks(c.s.id).at(-1)).toMatchObject({ type: 'turn', helper: true })
  })

  it('tells the director once what happened meanwhile', async () => {
    const c = await chat([{ stream: 'Cancelled.' }])
    await c.say('chore: cancel it')
    await c.say('now make it blue')
    expect(c.last()).toMatchObject({ model: { model: 'opus' } })
    expect(c.last()?.prompt).toMatch(/<meanwhile>[\s\S]*chore: cancel it[\s\S]*Cancelled\./)
    await c.say('and bigger')
    expect(c.last()?.prompt).not.toContain('<meanwhile>')
  })

  it('hands over without showing the word, and the director answers', async () => {
    const c = await chat([{ stream: HAND_OVER }])
    await c.say('chore? no')
    expect(c.engine.turns).toHaveLength(3)
    expect(c.last()?.errand).toBeUndefined()
    expect(c.shown()).toEqual(['Director here.', 'Director here.'])
    expect(c.rig.chat.blocks(c.s.id).at(-1)).not.toHaveProperty('helper')
    expect(c.rig.tools.closed).toBe(c.rig.tools.opened.length)
  })

  it('gives the director what a helper did before it failed', async () => {
    const c = await chat([{ tool: 'studio_ask', input: {} }, { fail: 'broken' }])
    await c.say('chore: two things')
    expect(c.last()?.prompt).toMatch(/<already_done>[\s\S]*studio_ask/)
    expect(c.shown().at(-1)).toBe('Director here.')
  })

  it('never even asks about first messages, pictures, mentions, links and long messages', async () => {
    const c = await chat([{ stream: 'no' }])
    expect(c.asked).toEqual([])
    await c.say('chore with a picture', 'queue', { imageIds: ['i'] })
    await c.say(`chore ${'x'.repeat(CHORE_MAX)}`)
    await c.say('chore https://example.com')
    await c.say('chore now', 'interrupt')
    await c.rig.runner.resume(c.s.id, 'chore: a job ended', 'Resumed')
    await c.rig.runner.idle(c.s.id)
    expect(c.asked).toEqual([])
    expect(c.engine.turns.every((t) => !t.errand)).toBe(true)
  })

  it('leaves the answer to an open question to the director', async () => {
    const c = await chat([{ stream: 'no' }])
    const at = 1
    await c.rig.chat.add(c.s.id, {
      type: 'plan',
      at,
      id: 'p',
      title: 'Plan',
      summary: 's',
      steps: [],
    })
    await c.say('chore: yes')
    expect(c.asked).toEqual([])
  })

  it('is off when the setting gives it no model', async () => {
    const c = await chat([{ stream: 'no' }], { helper: () => undefined })
    await c.say('chore: cancel')
    expect(c.last()?.errand).toBeUndefined()
  })
})
