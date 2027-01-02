import { chmod, mkdir, mkdtemp, readFile, stat, symlink, writeFile } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { makeReachable } from './reachable'

const folder = () => mkdtemp(join(tmpdir(), 'mw-reach-'))

describe.runIf(process.platform !== 'win32')('keeping a project reachable', () => {
  it('gives access back, and touches neither links nor render output', async () => {
    const dir = await folder()
    const outside = join(await folder(), 'secret')
    await writeFile(outside, 'x')
    await chmod(outside, 0o400)
    await symlink(outside, join(dir, 'link'))
    await mkdir(join(dir, 'renders'))
    await writeFile(join(dir, 'renders', 'a'), 'x')
    await chmod(join(dir, 'renders', 'a'), 0o400)
    await mkdir(join(dir, 'shut'))
    await writeFile(join(dir, 'shut', 'f'), 'x')
    await chmod(join(dir, 'shut', 'f'), 0)
    await chmod(join(dir, 'shut'), 0)
    expect(await makeReachable(dir)).toEqual([])
    expect(await readFile(join(dir, 'shut', 'f'), 'utf8')).toBe('x')
    expect((await stat(outside)).mode & 0o777).toBe(0o400)
    expect((await stat(join(dir, 'renders', 'a'))).mode & 0o777).toBe(0o400)
  })

  it('never deletes: long paths stay, and only what cannot be opened is named', async () => {
    const dir = await folder()
    const long = join(dir, ...Array.from({ length: 4 }, () => '\u0645'.repeat(100)))
    await mkdir(long, { recursive: true })
    await writeFile(join(long, 'mine'), 'x')
    expect(await makeReachable(dir)).toEqual([])
    const name = 'd'.repeat(200)
    const nest = `for i in 1 2 3 4 5 6 7; do mkdir ${name}; cd ${name}; done; echo x > deep`
    execFileSync('/bin/bash', ['-c', nest], { cwd: dir })
    expect(await makeReachable(dir)).toHaveLength(1)
    expect(await readFile(join(long, 'mine'), 'utf8')).toBe('x')
    const find = ['-c', 'find . -name deep 2>/dev/null | wc -l']
    expect(execFileSync('/bin/bash', find, { cwd: dir, encoding: 'utf8' }).trim()).toBe('1')
    execFileSync('/bin/rm', ['-rf', dir])
  })

  it('does not fail on a file that is gone', async () => {
    expect(await makeReachable(join(await folder(), 'no'))).toEqual([])
  })
})
