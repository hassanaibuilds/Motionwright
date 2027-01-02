import { randomUUID } from 'node:crypto'
import { mkdir, mkdtemp, realpath, symlink } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChatBlock } from '@shared/chat-blocks'
import type { ToolManifest } from '@shared/tools/manifest'
import { createFakeEngine } from '../../engine/fake'
import { FRESH_START_ABOVE, FRESH_START_AFTER_BREAK } from './handoff'
import { EARLIER_MAX, RECENT_MAX, handoffText } from './handoff-text'
import { makeJob } from './test-fakes'
import { createRunnerRig } from './test-setup'

const user = (text: string, extra: object = {}): ChatBlock =>
  ({ type: 'text', id: randomUUID(), role: 'user', text, ...extra }) as ChatBlock
const agent = (text: string): ChatBlock => ({ type: 'text', id: randomUUID(), role: 'agent', text })
const big = (n: number) => createFakeEngine([{ stream: 'ok' }], { usage: { contextTokens: n } })

const OVER = FRESH_START_ABOVE + 1

async function twoTurns(engine = big(OVER), overrides = {}, patch = {}) {
  const rig = await createRunnerRig(() => engine, overrides)
  const s = await rig.newSession(patch)
  await rig.runner.send(s.id, { text: 'never use the word hydration' }, 'queue')
  await rig.runner.idle(s.id)
  return { rig, s, engine }
}

describe('spec 101: a fresh start of the engine session', () => {
  it('starts a new session with a short memory once the old one is large', async () => {
    const { rig, s, engine } = await twoTurns()
    expect((await rig.sessions.get(s.id))?.engineContext).toBe(OVER)
    await rig.runner.send(s.id, { text: 'next step' }, 'queue')
    await rig.runner.idle(s.id)
    const [first, second] = engine.turns
    expect(second?.engineSessionId).toBeUndefined()
    expect(second?.newEngineSessionId).not.toBe(first?.newEngineSessionId)
    expect(second?.transcript).toContain('User: never use the word hydration')
    expect(second?.transcript).not.toContain('next step')
    expect(second?.prompt).toBe('next step')
    expect(second?.systemPrompt).toBe(first?.systemPrompt)
    expect((await rig.sessions.get(s.id))?.engineSessionId).toBe(second?.newEngineSessionId)
  })

  it('continues the session while it is small', async () => {
    const { rig, s, engine } = await twoTurns(big(FRESH_START_ABOVE))
    await rig.runner.send(s.id, { text: 'next' }, 'queue')
    await rig.runner.idle(s.id)
    expect(engine.turns[1]?.engineSessionId).toBe(engine.turns[0]?.newEngineSessionId)
    expect(engine.turns[1]?.transcript).toBeUndefined()
  })

  it('starts fresh sooner after a break of more than an hour', async () => {
    const start = { now: 1_000 }
    const engine = big(FRESH_START_AFTER_BREAK + 1)
    const { rig, s } = await twoTurns(engine, { now: () => start.now })
    for (const wait of [59, 61]) {
      start.now += wait * 60_000
      await rig.runner.send(s.id, { text: 'next' }, 'queue')
      await rig.runner.idle(s.id)
    }
    expect(engine.turns.map((t) => t.engineSessionId !== undefined)).toEqual([false, true, false])
  })

  it('tells the agent its folder and the date every turn', async () => {
    const { engine } = await twoTurns()
    expect(engine.turns[0]?.bearings).toMatch(/^Project folder: .*[\\/]work$/m)
    expect(engine.turns[0]?.bearings).toMatch(/^Today: \d{4}-\d\d-\d\d$/m)
  })

  it('names the real folder when the data folder is a link', async () => {
    const real = await realpath(await mkdtemp(join(tmpdir(), 'mw-real-')))
    const link = `${real}-link`
    await mkdir(join(real, 'work'))
    await symlink(real, link, 'junction')
    const { engine } = await twoTurns(big(1), { sessionDir: () => link })
    expect(engine.turns[0]?.bearings).toContain(`Project folder: ${join(real, 'work')}\n`)
  })

  it('keeps the session after a turn that did not end well', async () => {
    const engine = createFakeEngine(
      (_t, i) => (i === 1 ? [{ fail: 'broke' }] : [{ stream: 'ok' }]),
      {
        usage: { contextTokens: FRESH_START_ABOVE },
      },
    )
    const { rig, s } = await twoTurns(engine)
    for (const text of ['breaks', 'carry on']) {
      await rig.runner.send(s.id, { text }, 'queue')
      await rig.runner.idle(s.id)
      if (text === 'breaks') expect((await rig.sessions.get(s.id))?.engineContext).toBeUndefined()
    }
    expect(engine.turns[2]?.engineSessionId).toBe(engine.turns[0]?.newEngineSessionId)
  })

  it('keeps the session when the user interrupts', async () => {
    const { rig, s, engine } = await twoTurns()
    await rig.runner.send(s.id, { text: 'wait, other colour' }, 'interrupt')
    await rig.runner.idle(s.id)
    expect(engine.turns[1]?.engineSessionId).toBe(engine.turns[0]?.newEngineSessionId)
  })

  it('hands over guides, finished jobs, pictures and library items', async () => {
    const engine = big(OVER)
    const image = { mime: 'image/png' as const, base64: 'AAAA' }
    const gone = { id: randomUUID(), kind: 'logo', name: 'Old logo' }
    const rig = await createRunnerRig(() => engine, {
      catalog: {
        packLines: () => [],
        manifests: () => [{ name: 'video_write', pack: 'video' } as ToolManifest],
        skillFor: (p) => `HOW ${p} WORKS <div id="root">`,
      },
      resolveInput: async (_id, p) => {
        if (p.mentions?.length) throw new Error('gone')
        return { text: p.text, images: p.imageIds?.map(() => image) ?? [] }
      },
    })
    const made = await rig.newSession({ engineSessionId: 'old', engineContext: OVER })
    await rig.sessions.update(made.id, (c) => ({
      state: { ...c.state, loadedTools: ['video_write'] },
    }))
    const handle = { outputId: randomUUID(), versionId: 'v1' }
    const job = makeJob({
      ...{ sessionId: made.id, status: 'done', label: 'Voiceover' },
      result: { summary: '12 s', handles: [handle] },
    })
    rig.jobs.put(job)
    await rig.chat.add(
      made.id,
      user('like this', { attachments: [{ id: 'p1' }], mentions: [gone] }),
    )
    await rig.chat.add(made.id, {
      type: 'job',
      id: 'j',
      jobId: job.id,
      label: 'Voiceover',
    } as ChatBlock)
    await rig.runner.send(made.id, { text: 'go' }, 'queue')
    await rig.runner.idle(made.id)
    const turn = engine.turns[0]
    expect(turn?.prompt).toContain('HOW video WORKS <div id="root">')
    expect(turn?.prompt).toContain(`${handle.outputId}/v1`)
    expect(turn?.prompt).toContain('@Old logo is no longer in the library')
    expect(turn?.prompt.endsWith('go')).toBe(true)
    expect(turn?.images).toEqual([image])
  })

  it('goes on in the long session when a picture cannot be handed over', async () => {
    const engine = big(OVER)
    const rig = await createRunnerRig(() => engine, {
      resolveInput: async (_id, p) => {
        if (p.imageIds?.length) throw new Error('unreadable')
        return { text: p.text, images: [] }
      },
    })
    const s = await rig.newSession({ engineSessionId: 'old', engineContext: OVER })
    await rig.chat.add(s.id, user('look', { attachments: [{ id: 'p1' }] }))
    await rig.runner.send(s.id, { text: 'go' }, 'queue')
    await rig.runner.idle(s.id)
    expect(engine.turns[0]?.engineSessionId).toBe('old')
  })
})

describe('spec 101: the short form of a chat', () => {
  it('keeps a short chat whole', () => {
    expect(handoffText([user('a'), agent('b')])).toBe('User: a\nAgent: b')
    expect(handoffText([])).toBe('')
  })

  it('keeps the words of the user from old turns and the newest turns whole', () => {
    const old = [user('the mascot is Bruno'), agent(`old answer ${'x'.repeat(RECENT_MAX)}`)]
    const text = handoffText([...old, user('darker'), agent('made it darker')])
    expect(text).toContain('User: the mascot is Bruno')
    expect(text).not.toContain('old answer')
    expect(text).toContain('User: darker\nAgent: made it darker')
    expect(text).toMatch(/^…\(earlier turns omitted\)/)
  })

  it('stays within its size, also for one endless turn', () => {
    const many = Array.from({ length: 400 }, (_, i) => user(`${String(i)} ${'w'.repeat(200)}`))
    const endless = [user('start'), agent('y'.repeat(50_000)), agent('the end')]
    for (const blocks of [many, endless])
      expect(handoffText(blocks).length).toBeLessThan(RECENT_MAX + EARLIER_MAX + 200)
    expect(handoffText(endless)).toContain('the end')
  })
})
