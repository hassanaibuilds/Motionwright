import { readFile, readdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChatBlock } from '@shared/chat-blocks'
import { JOB_ACTIVE } from '../../project/go-back'
import { TURN_RUNNING } from '../turn/retry'
import { buildKit, testNative, until } from './e2e-kit'
import { partsPack, partsState } from './recovery-kit'

type Kit = Awaited<ReturnType<typeof buildKit>>
type Changes = Extract<ChatBlock, { type: 'changes' }>

const work = (k: Kit, id: string): string => join(k.root, 'data', 'sessions', id, 'work')
const changes = async (k: Kit, id: string): Promise<Changes[]> =>
  (await k.blocks(id)).filter((b): b is Changes => b.type === 'changes')
const say = async (k: Kit, id: string, text: string): Promise<void> => {
  await k.send(id, text)
  await k.harness.runner.idle(id)
}
describe('"Go back" end to end (spec 066)', () => {
  /** The fake agent writes the file named in the message while its turn runs. */
  const editing = async (extra = {}) => {
    const kit: Kit = await buildKit((turn) => {
      const [, name, text] = /write (\S+) (.+)/.exec(turn.prompt) ?? []
      if (name) pending.push(writeFile(join(turn.workingDir ?? '', name), text ?? ''))
      return [{ stream: 'Ok.' }]
    }, extra)
    return kit
  }
  const pending: Promise<void>[] = []

  it('puts the files back, can be undone, and tells the agent', async () => {
    const k = await editing()
    const id = await k.create('write script.md one')
    await k.harness.runner.idle(id)
    await say(k, id, 'write script.md two')
    await say(k, id, 'write extra.md more')
    await Promise.all(pending)
    const script = (): Promise<string> => readFile(join(work(k, id), 'script.md'), 'utf8')
    const second = (await changes(k, id))[1]
    const before = (await k.blocks(id)).length

    const r = await k.h['project:restore']({ sessionId: id, turnId: second?.pointId ?? '' })
    expect(r.changed.map((c) => c.path)).toEqual(['extra.md', 'script.md'])
    expect(await script()).toBe('one')
    expect(await readdir(work(k, id))).not.toContain('extra.md')
    expect((await k.blocks(id)).length).toBe(before + 1) // the chat stays, one block is added

    const back = (await changes(k, id)).at(-1)
    expect(back).toMatchObject({ source: 'go-back', total: 2 })
    await k.h['project:restore']({ sessionId: id, turnId: back?.pointId ?? '' })
    expect(await script()).toBe('two')
    expect(await readdir(work(k, id))).toContain('extra.md')

    await say(k, id, 'go on')
    expect(k.fake.turns.at(-1)?.bearings).toContain('pressed "Go back"')
  })

  it('is refused while a turn runs or a job of the chat is not finished', async () => {
    const state = partsState()
    const k = await buildKit((_t, i) => (i === 0 ? [{ stream: 'Ok.' }] : [{ hang: true }]), {
      extraPacks: [partsPack(state)],
    })
    const id = await k.create('hi')
    await k.harness.runner.idle(id)
    const point = (await k.blocks(id)).find((b) => b.type === 'turn')?.id ?? ''
    const { job } = await k.harness.queue.enqueue({
      lane: 'audio',
      kind: 'test.parts',
      payload: { parts: 1 },
      label: 'Voiceover',
      sessionId: id,
      waitedOn: false,
    })
    const goBack = () => k.h['project:restore']({ sessionId: id, turnId: point })
    await expect(goBack()).rejects.toThrow(JOB_ACTIVE)
    await k.harness.queue.cancel(job.id)
    await expect(goBack()).resolves.toEqual({ changed: [] })
    await k.send(id, 'work')
    await until(async () => k.fake.turns.length === 2)
    await expect(goBack()).rejects.toThrow(TURN_RUNNING)
    await k.h['chat:cancel']({ id })
  })

  it('makes a message sent during "Go back" wait for it', async () => {
    const k = await editing()
    const id = await k.create('hi')
    await k.harness.runner.idle(id)
    let release = (): void => undefined
    const held = k.harness.runner.hold(id, () => new Promise<void>((r) => (release = r)))
    await k.send(id, 'next')
    expect(k.fake.turns).toHaveLength(1)
    const idle = k.harness.runner.idle(id)
    release()
    await held
    await idle
    expect(k.fake.turns).toHaveLength(2)
  })

  it('opens the project folder of a chat that exists', async () => {
    const opened: string[] = []
    const native = { ...testNative, openFolder: async (p: string) => void opened.push(p) }
    const b = await buildKit([{ stream: 'Ok.' }], { native })
    const id = await b.create('hi')
    await b.h['project:openFolder']({ sessionId: id })
    expect(opened).toEqual([work(b, id)])
    await expect(
      b.h['project:openFolder']({ sessionId: '33333333-3333-4333-8333-333333333333' }),
    ).rejects.toThrow('does not exist')
  })
})
