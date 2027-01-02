import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import { createClaudeCliEngine } from '../../engine/claude-cli/adapter'
import { buildKit } from './e2e-kit'

/** Spec 068 with the real CLI: `MW_REAL_CLAUDE=/path/to/claude pnpm vitest run director.real`. One short turn. */
const path = process.env['MW_REAL_CLAUDE']
const engine = createClaudeCliEngine({
  claudePath: async () => path,
  env: () => ({ ...process.env, ANTHROPIC_MODEL: 'haiku' }),
})

describe.skipIf(!path)('the director with the real claude', () => {
  it(
    'writes the idea and its own choices into DIRECTION.md for a short brief',
    { timeout: 240_000 },
    async ({ expect }) => {
      const kit = await buildKit([], {
        engines: [engine],
        modules: { pathOf: async () => undefined },
      })
      const id = await kit.create(
        'I want a 20 second vertical video for people who forget to drink water. Settle the direction now, ask me nothing, and stop before you build anything.',
      )
      await kit.harness.runner.idle(id)
      const file = join(kit.root, 'data', 'sessions', id, 'work', 'DIRECTION.md')
      const text = await readFile(file, 'utf8')
      expect(text).toMatch(/Main idea:\W*\w+/i)
      expect(text.slice(text.search(/assumed/i)).length, text).toBeGreaterThan(80)
    },
  )
})
