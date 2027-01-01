import { mkdir, mkdtemp, readFile, readdir, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { ProjectInfo } from '@shared/project'
import { ensureRecord, readRecord } from './record'
import { RECORD_FILES } from './templates'

const empty = { brief: '', notes: [], plan: [] }
let dir: string
const text = (name: string): Promise<string> => readFile(join(dir, 'work', name), 'utf8')
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'mw-record-'))
})

describe('project record', () => {
  it('gives a new chat every record file, listed in the index, in English left to right', async () => {
    expect(await ensureRecord(dir, empty)).toEqual([...RECORD_FILES])
    expect((await readdir(join(dir, 'work'))).sort()).toEqual([...RECORD_FILES].sort())
    const index = await text('INDEX.md')
    for (const f of RECORD_FILES.slice(1)) expect(index).toContain(f)
    const { info, problems } = await readRecord(dir)
    expect(info).toMatchObject({ language: 'en', textDirection: 'ltr', finished: [] })
    expect(problems).toEqual([])
  })

  it('accepts Urdu, right to left', () => {
    expect(ProjectInfo.parse({ language: 'ur', textDirection: 'rtl' })).toMatchObject({
      language: 'ur',
      textDirection: 'rtl',
    })
  })

  it('fills the files of an older chat from its brief, notes and plan', async () => {
    await ensureRecord(dir, {
      brief: 'Goal: launch video\nTone: calm',
      notes: ['no red', 'logo\nbottom right'],
      plan: [
        { title: 'Script', done: true },
        { title: 'Render', done: false },
      ],
    })
    expect(await text('DIRECTION.md')).toContain('Goal: launch video\nTone: calm')
    expect(await text('DECISIONS.md')).toContain(
      '- (earlier note) no red\n- (earlier note) logo bottom right',
    )
    expect(await text('PLAN.md')).toContain('- [x] Script\n- [ ] Render')
  })

  it('never touches a file that exists', async () => {
    await mkdir(join(dir, 'work', 'video', 'old'), { recursive: true })
    await writeFile(join(dir, 'work', 'DIRECTION.md'), 'mine')
    await writeFile(join(dir, 'work', 'video', 'old', 'index.html'), 'old video')
    const made = await ensureRecord(dir, { ...empty, brief: 'other' })
    expect(made).not.toContain('DIRECTION.md')
    expect(await text('DIRECTION.md')).toBe('mine')
    expect(await text('video/old/index.html')).toBe('old video')
    expect(await ensureRecord(dir, empty)).toEqual([])
  })

  it('names a missing, linked or broken file instead of guessing', async () => {
    await ensureRecord(dir, empty)
    await writeFile(join(dir, 'work', 'PROJECT.json'), '{ nope')
    const linked = await mkdtemp(join(tmpdir(), 'mw-record-'))
    await mkdir(join(linked, 'work'))
    await writeFile(join(linked, 'secret'), 'SECRET')
    await symlink(join(linked, 'secret'), join(linked, 'work', 'DIRECTION.md'))
    expect((await readRecord(dir)).problems.join()).toContain('PROJECT.json is not valid')
    const r = await readRecord(linked)
    expect(r.direction).toBe('')
    expect(r.problems.join()).toContain('DIRECTION.md is missing')
  })
})
