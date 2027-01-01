import { mkdtemp, realpath, rm } from 'node:fs/promises'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { lockedEnv, readableFor, writeStarters } from './programs'

describe('programs of the locked terminal', () => {
  it('opens the whole app for the app node, and only the file for others', () => {
    expect(readableFor('/Applications/Motionwright.app/Contents/MacOS/Motionwright')).toBe(
      '/Applications/Motionwright.app',
    )
    expect(readableFor('/data/tools/ffmpeg/6.1.1/ffmpeg')).toBe('/data/tools/ffmpeg/6.1.1/ffmpeg')
  })

  it.runIf(process.platform !== 'win32')('writes a starter per installed program', async () => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), "mw it's ")))
    const readable = await writeStarters(dir, { node: process.execPath, ffmpeg: undefined })
    expect(readable).toEqual([await realpath(process.execPath)])
    const out = execFileSync(join(dir, 'bin', 'node'), ['-p', '"a b"'], { encoding: 'utf8' })
    expect(out).toBe('a b\n')
    await rm(dir, { recursive: true })
  })

  it('builds the environment from nothing', () => {
    const env = lockedEnv('/t')
    expect(env['HOME']).toBe('/t')
    expect(env['PATH']?.startsWith('/t/bin:')).toBe(true)
    expect(Object.keys(env).sort()).toEqual([
      'DO_NOT_TRACK',
      'ELECTRON_RUN_AS_NODE',
      'HOME',
      'LANG',
      'PATH',
      'SHELL',
      'SHELL_SESSIONS_DISABLE',
      'TMPDIR',
    ])
  })
})
