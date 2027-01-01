import { mkdir, mkdtemp, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lostDecisions, lostDecisionsLine, missingFinished } from './record-checks'
import { recordTemplates } from './templates'

const empty = recordTemplates({ brief: '', notes: [], plan: [] })['DECISIONS.md']

describe('record checks (spec 066)', () => {
  it('finds finished items without their file, or with a file outside the project', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-checks-'))
    await mkdir(join(dir, 'work', 'video', 'renders'), { recursive: true })
    await writeFile(join(dir, 'work', 'video', 'renders', 'final.mp4'), 'x')
    await writeFile(join(dir, 'session.json'), '{}')
    await symlink(join(dir, 'session.json'), join(dir, 'work', 'link.md'))
    const item = (file: string) => ({ item: file, file })
    const files = ['video/renders/final.mp4', 'gone.md', 'video', '../session.json', 'link.md']
    expect((await missingFinished(dir, files.map(item))).map((f) => f.file)).toEqual(files.slice(1))
  })

  it('lets decisions be added and moved, and names a changed or removed one', () => {
    const before = `${empty}- red is out\n- voice: calm\n`
    expect(lostDecisions(empty, before)).toEqual([])
    expect(lostDecisions(before, `${before}- logo right\n`)).toEqual([])
    expect(lostDecisions(before, '- voice: calm\n- red is out')).toEqual([])
    expect(lostDecisions(before, `${empty}- red is fine\n- voice: calm\n`)).toEqual([
      '- red is out',
    ])
    expect(lostDecisions('- a\n- a', '- a')).toEqual(['- a'])
    expect(lostDecisions(before, '')).toHaveLength(2)
  })

  it('keeps the message short', () => {
    const line = lostDecisionsLine(Array.from({ length: 9 }, () => 'x'.repeat(900)))
    expect(line).toContain('and 4 more')
    expect(line.length).toBeLessThan(1200)
  })
})
