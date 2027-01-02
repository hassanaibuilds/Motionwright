import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildKit } from './e2e-kit'

type Kit = Awaited<ReturnType<typeof buildKit>>
const OK = [{ stream: 'Ok.' }]
const IDEA = '- Main idea: A bakery that opens at midnight'
const DECISIONS = Array.from({ length: 60 }, (_, i) => `- day ${i}: decision number ${i}, approved`)

const session = (k: Kit, id: string): string => join(k.root, 'data', 'sessions', id)
const restart = (k: Kit) => buildKit(OK, { root: k.root, dataDir: join(k.root, 'data') })
const say = async (k: Kit, id: string, text: string): Promise<void> => {
  await k.send(id, text)
  await k.harness.runner.idle(id)
}
/** A chat whose record holds the idea and 60 decisions. */
async function started() {
  const k = await buildKit(OK)
  const id = await k.create('Make a film about a bakery')
  await k.harness.runner.idle(id)
  const work = join(session(k, id), 'work')
  await writeFile(join(work, 'DIRECTION.md'), `# Direction\n\n${IDEA}\n`)
  await writeFile(join(work, 'DECISIONS.md'), `# Decisions\n\n${DECISIONS.join('\n')}\n`)
  return { k, id, work }
}

describe('the project is remembered by its files (spec 066)', () => {
  it('a new engine session without a transcript gets the idea and every decision', async () => {
    const { k, id } = await started()
    await k.harness.store.update(id, (s) => {
      const { engineSessionId, ...rest } = s
      void engineSessionId
      return { ...rest, engineSessionId: undefined }
    })
    await say(k, id, 'go on')
    const turn = k.fake.turns.at(-1)
    expect(turn?.engineSessionId).toBeUndefined()
    expect(turn?.transcript).toBeUndefined()
    for (const line of [IDEA, ...DECISIONS]) expect(turn?.bearings).toContain(line)
    expect(turn?.systemPrompt).toContain('INDEX.md')
  })

  it('a long chat and an app restart still send the idea and every decision', async () => {
    const { k, id } = await started()
    for (let i = 0; i < 300; i++)
      await k.harness.chat.add(id, {
        type: 'text',
        at: i,
        id: `old-${i}`,
        role: i % 2 ? 'agent' : 'user',
        text: `message ${i} `.repeat(40),
      })
    await k.harness.stop()
    const b = await restart(k)
    await say(b, id, 'go on')
    for (const line of [IDEA, ...DECISIONS]) expect(b.fake.turns.at(-1)?.bearings).toContain(line)
  })

  it('an old chat gets the record and the new rules, and carries on without its engine session', async () => {
    const k = await buildKit((t) =>
      t.engineSessionId ? [{ fail: 'No conversation found', code: 'session-lost' }] : OK,
    )
    const { id } = await k.harness.store.create('Old chat')
    const old = session(k, id)
    await k.harness.store.update(id, (s) => ({
      engineSessionId: 'from-the-old-folder',
      state: {
        ...s.state,
        brief: 'Goal: launch film',
        notes: ['no red'],
        plan: [{ title: 'Script', done: true }],
      },
    }))
    await writeFile(join(old, 'system-prompt.md'), 'You have no file access.')
    await mkdir(join(old, 'work', 'video', 'a'), { recursive: true })
    await writeFile(join(old, 'work', 'video', 'a', 'index.html'), '<p>old video</p>')
    await k.harness.chat.add(id, { type: 'text', at: 1, id: 'u', role: 'user', text: 'My film' })

    await say(k, id, 'go on')
    const turn = k.fake.turns.at(-1)
    expect(turn?.bearings).toContain('Goal: launch film')
    expect(turn?.bearings).toContain('no red')
    expect(turn?.systemPrompt).not.toContain('You have no file access.')
    expect(turn?.transcript).toContain('My film')
    expect(await readFile(join(old, 'work', 'PLAN.md'), 'utf8')).toContain('- [x] Script')
    expect(await readFile(join(old, 'work', 'video', 'a', 'index.html'), 'utf8')).toBe(
      '<p>old video</p>',
    )
    const blocks = await k.blocks(id)
    expect(blocks.some((b) => b.type === 'error')).toBe(false)
    expect(blocks.some((b) => b.type === 'changes')).toBe(false) // making the record is not a change
  })
})
