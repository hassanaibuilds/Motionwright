import {
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  stat,
  symlink,
  writeFile,
} from 'node:fs/promises'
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

  it('removes folders nested too deeply to open, and nothing else', async () => {
    const dir = await folder()
    await writeFile(join(dir, 'keep'), 'x')
    const name = 'd'.repeat(200)
    execFileSync(
      '/bin/bash',
      ['-c', `for i in 1 2 3 4 5 6 7; do mkdir ${name}; cd ${name}; done`],
      {
        cwd: dir,
      },
    )
    expect(await makeReachable(dir)).toHaveLength(1)
    expect(await makeReachable(dir)).toEqual([])
    expect(await readdir(dir)).toContain('keep')
  })

  it('does not fail on a file that is gone', async () => {
    expect(await makeReachable(join(await folder(), 'no'))).toEqual([])
  })
})
