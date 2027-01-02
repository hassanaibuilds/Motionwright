import { execFileSync } from 'node:child_process'
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import { createRestoreStore, NO_POINT } from './store'

let session: string
let work: string
const store = createRestoreStore({ maxBytes: 1000 })
const put = async (path: string, text: string | Buffer): Promise<void> => {
  await mkdir(dirname(join(work, path)), { recursive: true })
  await writeFile(join(work, path), text)
}
const text = (path: string): Promise<string> => readFile(join(work, path), 'utf8')
const files = async (): Promise<string[]> =>
  (await readdir(work, { recursive: true, withFileTypes: true }))
    .filter((e) => !e.isDirectory())
    .map((e) => join(e.parentPath, e.name).slice(work.length + 1))
    .sort()
const step = { title: 'Write the script', done: true }

beforeEach(async () => {
  session = await mkdtemp(join(tmpdir(), 'mw-restore-'))
  work = join(session, 'work')
  await put('DIRECTION.md', 'bold')
  await put('video/a/index.html', '<h1>one</h1>')
  await put('video/a/logo.png', Buffer.from([0, 255, 13, 10, 1]))
})

describe('restore store (spec 066)', () => {
  it.runIf(process.platform !== 'win32')('takes a point past a file nobody may read', async () => {
    await chmod(join(work, 'DIRECTION.md'), 0)
    await store.take(session, 't1', [])
    await put('DIRECTION.md', 'loud')
    await store.restore(session, 't1', 'safe', [])
    expect(await text('DIRECTION.md')).toBe('bold')
  })

  it.runIf(process.platform === 'darwin')('takes a point past a too deep folder', async () => {
    const nest = `for i in 1 2 3 4 5 6 7; do mkdir ${'d'.repeat(200)}; cd d*; done; echo x > deep`
    execFileSync('/bin/bash', ['-c', nest], { cwd: work })
    await store.take(session, 't1', [])
    await put('DIRECTION.md', 'loud')
    await store.restore(session, 't1', 'safe', [])
    expect(await text('DIRECTION.md')).toBe('bold')
    expect((await readdir(work)).some((n) => n.startsWith('ddd'))).toBe(true)
    execFileSync('/bin/rm', ['-rf', session])
  })

  it('puts back changed, new and deleted files, byte for byte, and the plan', async () => {
    await store.take(session, 't1', [step])
    await put('video/a/index.html', '<h1>two</h1>')
    await rm(join(work, 'video/a/logo.png'))
    await put('video/b/new.html', 'new')
    const r = await store.restore(session, 't1', 'safe', [])
    expect(r.changed).toEqual([
      { path: 'video/a/index.html', change: 'changed' },
      { path: 'video/a/logo.png', change: 'added' },
      { path: 'video/b/new.html', change: 'deleted' },
    ])
    expect(r).toMatchObject({ kept: [], plan: [step] })
    expect(await files()).toEqual(['DIRECTION.md', 'video/a/index.html', 'video/a/logo.png'])
    expect(await readdir(join(work, 'video'))).toEqual(['a'])
    expect(await text('video/a/index.html')).toBe('<h1>one</h1>')
    expect([...(await readFile(join(work, 'video/a/logo.png')))]).toEqual([0, 255, 13, 10, 1])
  })

  it('can undo a restore', async () => {
    await store.take(session, 't1', [])
    await put('video/a/index.html', 'two')
    await put('extra.md', 'extra')
    await store.restore(session, 't1', 'safe', [step])
    const r = await store.restore(session, 'safe', 'safe-2', [])
    expect(r.plan).toEqual([step])
    expect(await text('video/a/index.html')).toBe('two')
    expect(await text('extra.md')).toBe('extra')
  })

  it('lists what changed between two points', async () => {
    await store.take(session, 't1', [])
    await store.take(session, 't2', [])
    expect(await store.diff(session, 't1', 't2')).toEqual([])
    await put('DIRECTION.md', 'calm')
    await store.take(session, 't2', [])
    expect(await store.diff(session, 't1', 't2')).toEqual([
      { path: 'DIRECTION.md', change: 'changed' },
    ])
    expect(await store.diff(session, 't1', 'nope')).toBeUndefined()
  })

  it('sees an edit of the same length made right after a point', async () => {
    await store.take(session, 't1', [])
    await put('DIRECTION.md', 'calm')
    await store.take(session, 't2', [])
    expect(await store.diff(session, 't1', 't2')).toHaveLength(1)
  })

  it('keeps render output and covers files a .gitignore would hide', async () => {
    await put('.gitignore', '*.md\n')
    await put('notes.md', 'one')
    await store.take(session, 't1', [])
    await put('notes.md', 'two')
    await put('video/a/renders/draft.mp4', 'film')
    const r = await store.restore(session, 't1', 'safe', [])
    expect(r.changed.map((c) => c.path)).toEqual(['notes.md'])
    expect(await text('notes.md')).toBe('one')
    expect(await text('video/a/renders/draft.mp4')).toBe('film')
  })

  it('never deletes or replaces a file that is too big for a point', async () => {
    await put('grows.txt', 'small')
    await store.take(session, 't1', [])
    await put('big.wav', 'x'.repeat(2000))
    await put('grows.txt', 'y'.repeat(2000))
    const r = await store.restore(session, 't1', 'safe', [])
    expect(r.kept).toEqual(['grows.txt'])
    expect((await text('big.wav')).length).toBe(2000)
    expect((await text('grows.txt')).length).toBe(2000)
  })

  it('keeps a file that was too big at the point and is small now', async () => {
    await put('big.txt', 'x'.repeat(2000))
    await store.take(session, 't1', [])
    await put('big.txt', 'small now')
    await store.restore(session, 't1', 'safe', [])
    expect(await text('big.txt')).toBe('small now')
  })

  it('handles a file that became a folder and a folder that became a file', async () => {
    await put('a', 'file')
    await put('b/c.txt', 'in folder')
    await store.take(session, 't1', [])
    await rm(join(work, 'a'))
    await rm(join(work, 'b'), { recursive: true })
    await put('a/x.txt', 'x')
    await put('b', 'file')
    expect((await store.restore(session, 't1', 'safe', [])).kept).toEqual([])
    expect(await text('a')).toBe('file')
    expect(await text('b/c.txt')).toBe('in folder')
  })

  it.skipIf(process.platform === 'win32')('never writes through a link', async () => {
    const outside = await mkdtemp(join(tmpdir(), 'mw-outside-'))
    await store.take(session, 't1', [])
    await rm(join(work, 'video'), { recursive: true })
    await symlink(outside, join(work, 'video'))
    const r = await store.restore(session, 't1', 'safe', [])
    expect(r.kept).toEqual(['video/a/index.html', 'video/a/logo.png'])
    expect(await readdir(outside)).toEqual([])
  })

  it('survives a broken index and refuses an unknown or odd point', async () => {
    await store.take(session, 't1', [])
    await writeFile(join(session, 'restore', 'index'), 'broken')
    await put('DIRECTION.md', 'calm')
    await store.restore(session, 't1', 'safe', [])
    expect(await text('DIRECTION.md')).toBe('bold')
    await expect(store.restore(session, 'nope', 's', [])).rejects.toThrow(NO_POINT)
    await expect(store.take(session, '../x', [])).rejects.toThrow('not valid')
    expect(await store.has(session, 't1')).toBe(true)
  })

  it('runs calls for one project one after the other', async () => {
    await Promise.all(['a', 'b', 'c'].map((id) => store.take(session, id, [])))
    expect(await store.diff(session, 'a', 'c')).toEqual([])
  })
})
