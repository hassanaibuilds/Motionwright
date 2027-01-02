import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { planDelivery } from './delivery'
import { enginePaths, VOICE_ENGINE_VERSION } from '../clone/engine-paths'
import { createLiveAudio } from './index'
import { createSynthMusic } from './synth-music'

describe('live audio ports (spec 052 Phase 2)', () => {
  it('plans delivery: a script becomes lines with pauses and the last line has none', () => {
    const plan = planDelivery({ script: 'Hello there. Is it ready? Yes, it is!' })
    expect(plan.lines).toHaveLength(3)
    expect(plan.units.at(-1)?.pauseAfter).toBe(0)
    expect(() => planDelivery({ script: '...' })).toThrow(/no words/i)
  })

  it('synth music is the same file for the same seed and differs for another', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-synth-'))
    const music = createSynthMusic()
    const make = async (name: string, seed: number) => {
      const outFile = join(dir, name)
      await music.generate({ seconds: 3, mood: 'upbeat', seed, outFile })
      return readFile(outFile)
    }
    const [a, b, c] = [await make('a.wav', 1), await make('b.wav', 1), await make('c.wav', 2)]
    expect(a.equals(b)).toBe(true)
    expect(a.equals(c)).toBe(false)
  })

  // Starting the engine reads thousands of files: over two minutes the first time (spec 058).
  it('answers the tools without starting the engine', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mw-live-'))
    const paths = enginePaths(join(root, 'tools', 'voice-engine', VOICE_ENGINE_VERSION))
    if (!paths) return // no voice engine for this computer
    const started = join(root, 'started')
    await mkdir(dirname(paths.python), { recursive: true })
    await mkdir(paths.weightsDir, { recursive: true })
    await writeFile(paths.python, `#!/bin/sh\ntouch "${started}"\n`, { mode: 0o755 })
    const live = createLiveAudio({ modulePath: async () => paths.python, root, dataDir: root })
    expect(await live.tools.engineBlocker()).toBeUndefined()
    expect(existsSync(started)).toBe(false)
  })

  it('without the speech modules there is no transcriber, and the voice says the engine is missing', async () => {
    const root = await mkdtemp(join(tmpdir(), 'mw-live-'))
    const live = createLiveAudio({ modulePath: async () => undefined, root, dataDir: root })
    expect(await live.runners.transcriber()).toBeUndefined()
    expect(await live.tools.engineBlocker()).toMatch(/voice engine is not installed/)
    expect(await live.tools.ownVoices()).toEqual([])
    await expect(
      (await live.runners.voice())?.speak({
        text: 'Hi.',
        voiceId: 'pack-arlo',
        speed: 1,
        outFile: join(root, 'x.wav'),
      }),
    ).rejects.toThrow(/voice engine is not installed/)
  })
})
