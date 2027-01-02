import { mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import type { ChatBlock } from '@shared/chat-blocks'
import { Session } from '@shared/sessions'
import { createGoBack, WAITING_TO_RETRY } from './go-back'
import type { GoBackDeps } from './go-back'
import { CUT_OFF_NOTE, openGoBack, recoverGoBack } from './go-back-open'
import { ensureProjectDir } from './paths'
import { createRestoreStore } from './restore/store'

const AT = '2027-01-02T00:00:00.000Z'
const ID = '33333333-3333-4333-8333-333333333333'

async function kit(over: Partial<GoBackDeps> = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'mw-back-'))
  const work = await ensureProjectDir(dir)
  const restore = createRestoreStore()
  const session = Session.parse({ id: ID, title: 't', createdAt: AT, updatedAt: AT })
  const blocks: ChatBlock[] = []
  let n = 0
  const deps: GoBackDeps = {
    restore,
    sessionDir: () => dir,
    sessions: { get: async () => session, update: async () => session },
    jobs: { list: async () => [] },
    runner: { hold: (_id, run) => run() },
    autoRetry: { has: () => false },
    chat: {
      add: async (_id, b) => {
        blocks.push(b)
        return {} as never
      },
    },
    now: () => 1,
    newId: () => `id-${++n}`,
    ...over,
  }
  const put = (text: string) => writeFile(join(work, 'a.md'), text)
  const text = () => readFile(join(work, 'a.md'), 'utf8')
  await put('one')
  await restore.take(dir, 't1', [])
  await put('two')
  return { dir, deps, restore, blocks, put, text, goBack: createGoBack(deps) }
}
const undoPoint = (blocks: ChatBlock[]): string => {
  const b = blocks.find((x) => x.type === 'changes')
  return b?.type === 'changes' ? b.pointId : ''
}

describe('"Go back" that does not finish (spec 066)', () => {
  it('can be undone after the app closed in the middle', async () => {
    const k = await kit()
    await k.restore.take(k.dir, 'safe', []) // what "Go back" does first
    await openGoBack(k.dir, 'safe')
    await k.put('half') // then the app is killed
    await recoverGoBack(k.deps, ID)
    await recoverGoBack(k.deps, ID)
    expect(k.blocks).toHaveLength(2)
    expect(k.blocks[1]).toMatchObject({ type: 'note', text: CUT_OFF_NOTE })
    await k.goBack(ID, undoPoint(k.blocks))
    expect(await k.text()).toBe('two')
  })

  it('can be undone when saving the plan fails after the files were put back', async () => {
    let fail = true
    const k = await kit()
    const { update } = k.deps.sessions
    k.deps.sessions.update = async (...a) => {
      if (fail) throw new Error('disk full')
      return update(...a)
    }
    await expect(k.goBack(ID, 't1')).rejects.toThrow('disk full')
    expect(await k.text()).toBe('one')
    fail = false
    await k.goBack(ID, undoPoint(k.blocks))
    expect(await k.text()).toBe('two')
  })

  it('leaves no trace when the point does not exist', async () => {
    const k = await kit()
    await expect(k.goBack(ID, 'nope')).rejects.toThrow('no restore point')
    await recoverGoBack(k.deps, ID)
    expect(k.blocks).toEqual([])
    expect(await k.text()).toBe('two')
  })

  it('is refused while the chat waits to carry on', async () => {
    const k = await kit({ autoRetry: { has: () => true } })
    await expect(k.goBack(ID, 't1')).rejects.toThrow(WAITING_TO_RETRY)
    expect(await k.text()).toBe('two')
  })
})
