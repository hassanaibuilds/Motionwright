import { mkdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChatBlock } from '@shared/chat-blocks'
import type { EngineTurnInput } from '../engine/port'
import { createFakeEngine } from '../engine/fake'
import type { FakeStep } from '../engine/fake'
import { createRunnerRig } from '../harness/turn/test-setup'
import { createFakeToolServer } from '../harness/turn/test-fakes'
import { createTurnRunner } from '../harness/turn/runner'
import { createRestoreStore } from './restore/store'
import type { RestoreStore } from './restore/store'
import { createTurnFiles, NO_POINT_NOTE } from './turn-files'
import { changesBlock } from './turn-notices'

/** A runner whose fake agent edits files: `edit` runs while the turn runs. */
async function kit(
  edit: (dir: string, turn: number) => Promise<void>,
  restore: RestoreStore = createRestoreStore(),
  end: (turn: number) => FakeStep[] = () => [],
) {
  const engine = createFakeEngine(
    (_t: EngineTurnInput, i) => [{ tool: 'edit', input: i }, { stream: 'ok' }, ...end(i)],
    {
      callTool: async (_mcp, _tool, i) => {
        await edit(engine.turns.at(-1)?.workingDir ?? '', Number(i))
        return { ok: true, text: 'ok' }
      },
    },
  )
  const logged: string[] = []
  const rig = await createRunnerRig(() => engine, { tools: createFakeToolServer(['edit']) })
  const files = createTurnFiles({
    ...rig.deps,
    restore,
    log: (m) => void logged.push(m),
  })
  const runner = createTurnRunner({ ...rig.deps, files })
  const s = await rig.newSession()
  const dir = join(rig.dataDir, 'sessions', s.id, 'work')
  const say = async (text: string): Promise<void> => {
    await runner.send(s.id, { text }, 'queue')
    await runner.idle(s.id)
  }
  const changes = () =>
    rig.chat
      .blocks(s.id)
      .filter((b): b is Extract<ChatBlock, { type: 'changes' }> => b.type === 'changes')
  return { engine, rig, files, runner, id: s.id, dir, say, changes, logged, restore }
}

describe('project files around a turn (spec 066)', () => {
  it('shows what the turn changed under the turn, and nothing when it changed nothing', async () => {
    const k = await kit(async (dir, i) => {
      if (i === 0) await writeFile(join(dir, 'DIRECTION.md'), 'Bold and fast')
      if (i === 0) await writeFile(join(dir, 'script.md'), 'Hi')
    })
    await k.say('make it bold')
    const blocks = k.rig.chat.blocks(k.id)
    const turn = blocks.at(-2)
    expect(turn?.type).toBe('turn')
    expect(blocks.at(-1)).toMatchObject({
      type: 'changes',
      source: 'turn',
      pointId: turn?.id,
      total: 2,
      files: [
        { path: 'DIRECTION.md', change: 'changed' },
        { path: 'script.md', change: 'added' },
      ],
    })
    await k.say('thanks')
    expect(k.changes()).toHaveLength(1)
  })

  it('tells the next turn about hand edits and keeps them in its restore point', async () => {
    const k = await kit(async (dir, i) => {
      if (i === 1) await writeFile(join(dir, 'FACTS.md'), 'agent')
    })
    await k.say('one')
    expect(k.engine.turns[0]?.bearings).not.toContain('Changed since your last turn')
    await writeFile(join(k.dir, 'FACTS.md'), 'by hand')
    await k.say('two')
    expect(k.engine.turns[1]?.bearings).toContain('FACTS.md (changed)')
    const point = k.changes()[0]?.pointId ?? ''
    await k.restore.restore(k.rig.deps.sessionDir(k.id), point, 'safe', [])
    expect(await readFile(join(k.dir, 'FACTS.md'), 'utf8')).toBe('by hand')
    await k.say('three')
  })

  it('tells again when the turn that was told failed', async () => {
    const k = await kit(
      async () => undefined,
      undefined,
      (i) => (i === 1 ? [{ fail: 'crash' }] : []),
    )
    await k.say('one')
    await writeFile(join(k.dir, 'FACTS.md'), 'by hand')
    await k.say('two')
    await k.say('three')
    await k.say('four')
    expect(k.engine.turns[2]?.bearings).toContain('FACTS.md (changed)')
    expect(k.engine.turns[3]?.bearings).not.toContain('FACTS.md (changed)')
  })

  it('still tells about a "Go back" after a turn that was stopped before it reached the agent', async () => {
    const k = await kit(async () => undefined)
    await k.say('one')
    await k.rig.chat.add(k.id, changesBlock(1, 'c', 'p', 'go-back', []))
    const t = { type: 'turn', at: 2, id: 'never-ran', startedAt: 1, endedAt: 2 } as const
    await k.rig.chat.add(k.id, { ...t, state: 'stopped' })
    await k.say('two')
    expect(k.engine.turns[1]?.bearings).toContain('pressed "Go back"')
  })

  it('reports hand edits made after a failed first turn', async () => {
    const k = await kit(
      async () => undefined,
      undefined,
      (i) => (i === 0 ? [{ fail: 'crash' }] : []),
    )
    await k.say('one')
    await writeFile(join(k.dir, 'FACTS.md'), 'by hand')
    await k.say('two')
    expect(k.engine.turns[1]?.bearings).toContain('FACTS.md (changed)')
  })

  it('reports hand edits later when they could not be read before this turn', async () => {
    const real = createRestoreStore()
    let broken = false
    const k = await kit(async () => undefined, {
      ...real,
      take: async (dir, id, plan) => {
        if (broken && id !== 'seen' && id !== 'ended') throw new Error('locked')
        await real.take(dir, id, plan)
      },
    })
    await k.say('one')
    await writeFile(join(k.dir, 'FACTS.md'), 'by hand')
    broken = true
    await k.say('two')
    broken = false
    await k.say('three')
    expect(k.engine.turns[2]?.bearings).toContain('FACTS.md (changed)')
  })

  it('tells the next turn that files were put back', async () => {
    const k = await kit(async () => undefined)
    await k.say('one')
    await k.rig.chat.add(k.id, changesBlock(1, 'c', 'p', 'go-back', []))
    await k.say('two')
    expect(k.engine.turns[1]?.bearings).toContain('pressed "Go back"')
    await k.say('three')
    expect(k.engine.turns[2]?.bearings).not.toContain('pressed "Go back"')
  })

  it('gives a turn cut off by a closed app its changes block', async () => {
    const k = await kit(async () => undefined)
    await k.say('one')
    await k.files.begin(k.id, 'cut-off', [])
    await writeFile(join(k.dir, 'half.md'), 'half')
    await k.files.recover(k.id)
    await k.files.recover(k.id)
    expect(k.changes()).toHaveLength(1)
    expect(k.changes()[0]).toMatchObject({ pointId: 'cut-off', total: 1 })
  })

  it('shows the user and tells the agent when earlier decisions were changed', async () => {
    const k = await kit(async (dir, i) => {
      if (i === 0) await writeFile(join(dir, 'DECISIONS.md'), '- no red\n- calm voice\n')
      if (i === 1) await writeFile(join(dir, 'DECISIONS.md'), '- red is fine\n- calm voice\n')
    })
    await k.say('one')
    const notices = () => k.rig.chat.blocks(k.id).filter((b) => b.type === 'notice')
    expect(notices()).toEqual([])
    await k.say('two')
    expect(notices()).toMatchObject([
      { topic: 'project', text: expect.stringContaining('"- no red"') },
    ])
    await k.say('three')
    expect(k.engine.turns[2]?.bearings).toContain('Earlier decisions were changed or removed')
    await k.say('four')
    expect(k.engine.turns[3]?.bearings).not.toContain('Earlier decisions were changed or removed')
  })

  it('reports an item listed as finished whose file does not exist', async () => {
    const k = await kit(async (dir, i) => {
      const finished = [{ item: 'Script', file: 'script.md' }]
      if (i === 0) await writeFile(join(dir, 'PROJECT.json'), JSON.stringify({ finished }))
      if (i === 1) await writeFile(join(dir, 'script.md'), 'Hi')
    })
    await k.say('one')
    const line = 'Listed as finished, but the file does not exist: Script (script.md).'
    expect(k.rig.chat.blocks(k.id)).toContainEqual(
      expect.objectContaining({ type: 'note', text: line }),
    )
    await k.say('two')
    expect(k.engine.turns[1]?.bearings).toContain(line)
    await k.say('three')
    expect(k.engine.turns[2]?.bearings).not.toContain(line)
  })

  it('runs the turn and says so when no restore point can be made', async () => {
    const restore = createRestoreStore()
    const k = await kit(async () => undefined, {
      ...restore,
      take: async () => {
        throw new Error('disk full')
      },
    })
    await k.say('one')
    const blocks = k.rig.chat.blocks(k.id)
    expect(blocks).toContainEqual(expect.objectContaining({ type: 'note', text: NO_POINT_NOTE }))
    expect(blocks.find((b) => b.type === 'turn')).toMatchObject({ state: 'done' })
    expect(k.logged.length).toBeGreaterThan(0)
  })

  it('does not make the folder of a deleted chat again', async () => {
    const k = await kit(async () => undefined)
    await mkdir(k.dir, { recursive: true })
    await rm(k.rig.deps.sessionDir(k.id), { recursive: true })
    await k.files.end(k.id, 't', 'done')
    await k.files.begin(k.id, 't', [])
    await expect(stat(k.rig.deps.sessionDir(k.id))).rejects.toThrow()
  })
})
