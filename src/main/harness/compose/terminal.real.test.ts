import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import { createClaudeCliEngine } from '../../engine/claude-cli/adapter'
import { buildKit } from './e2e-kit'

/**
 * Spec 067 with the real CLI: `MW_REAL_CLAUDE=/path/to/claude pnpm vitest run terminal.real`.
 * Dummy chats, small model. One command runs past two minutes: the CLI gives up on app tools after 60 seconds and moves
 * them to the background after 120, unless told otherwise.
 */
const path = process.env['MW_REAL_CLAUDE']
const engine = createClaudeCliEngine({
  claudePath: async () => path,
  env: () => ({ ...process.env, ANTHROPIC_MODEL: 'haiku' }),
})

async function ask(text: string) {
  const kit = await buildKit([], {
    engines: [engine],
    modules: { pathOf: async () => undefined },
  })
  const id = await kit.create(text)
  await kit.harness.runner.idle(id)
  const blocks = await kit.blocks(id)
  return { blocks, work: join(kit.root, 'data', 'sessions', id, 'work') }
}

describe.skipIf(!path || process.platform !== 'darwin')('terminal with the real claude', () => {
  it.concurrent('runs a script when asked', { timeout: 180_000 }, async ({ expect }) => {
    const { blocks, work } = await ask(
      'Write count.js that prints how many words are in DIRECTION.md and also saves the number to count.txt, then run it. Do only this.',
    )
    const calls = blocks.filter((b) => b.type === 'tool-call' && b.name === 'terminal_run')
    expect(calls.length, JSON.stringify(blocks).slice(-1500)).toBeGreaterThan(0)
    expect(calls.at(-1)).toMatchObject({ state: 'done', label: 'Running a script' })
    expect(Number(await readFile(join(work, 'count.txt'), 'utf8'))).toBeGreaterThan(0)
  })

  it.concurrent(
    'waits for one that takes over two minutes',
    { timeout: 260_000 },
    async ({ expect }) => {
      const { blocks, work } = await ask(
        'Run exactly this once with terminal_run and timeoutSeconds 200: sleep 130; echo finished > slow.txt; echo slow-ok',
      )
      const call = blocks.find((b) => b.type === 'tool-call' && b.name === 'terminal_run')
      expect(call, JSON.stringify(blocks).slice(-1500)).toMatchObject({ state: 'done' })
      expect(JSON.stringify(call)).toContain('slow-ok')
      expect(await readFile(join(work, 'slow.txt'), 'utf8')).toBe('finished\n')
    },
  )
})
