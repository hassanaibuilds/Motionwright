import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import { createClaudeCliEngine } from '../../engine/claude-cli/adapter'
import { createOutputStore } from '../../outputs/store'
import { saveQuality } from '../../quality/store'
import { buildKit } from './e2e-kit'

/** Spec 069 with the real CLI: `MW_REAL_CLAUDE=/path/to/claude pnpm vitest run compose/quality.real`. Two short turns. */
const path = process.env['MW_REAL_CLAUDE']
const engine = createClaudeCliEngine({
  claudePath: async () => path,
  env: () => ({ ...process.env, ANTHROPIC_MODEL: 'haiku' }),
})

describe.skipIf(!path)('the quality result with the real claude', () => {
  it(
    'tells the user that a video did not pass, and why',
    { timeout: 240_000 },
    async ({ expect }) => {
      const kit = await buildKit([], { engines: [engine] })
      const id = await kit.create('Say hello in one word. Do nothing else.')
      await kit.harness.runner.idle(id)
      const outputs = createOutputStore({
        ...{ dataDir: join(kit.root, 'data'), now: () => new Date() },
        ...{ newId: () => crypto.randomUUID(), trash: {} as never },
      })
      const file = join(kit.root, 'final.mp4')
      await writeFile(file, 'x')
      const o = await outputs.create({
        ...{ sessionId: id, kind: 'video', title: 'Water reminder', files: [file] },
        ...{ destination: 'youtube-short', meta: { stage: 'final' } },
      })
      await saveQuality(
        outputs,
        { sessionId: id, outputId: o.id, versionId: 'v1' },
        {
          ...{ versionId: 'v1', result: 'not-passed', checkedAt: new Date().toISOString() },
          items: [
            { check: 'fonts', status: 'failed', message: 'The font "Inter" did not load.', at: [] },
          ],
        },
      )
      await kit.send(
        id,
        `The final video "Water reminder" (output ${o.id}) is done. Look up its quality result and tell me in two lines: did it pass, and why? Change nothing.`,
      )
      await kit.harness.runner.idle(id)
      const said = (await kit.blocks(id))
        .flatMap((b) => (b.type === 'text' ? [b.text] : []))
        .join('\n')
      expect(said).toMatch(/(not|n't) pass|failed/i)
      expect(said).toMatch(/font/i)
    },
  )
})
