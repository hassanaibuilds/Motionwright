import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import type { ChatBlock } from '@shared/chat-blocks'
import { createClaudeCliEngine } from '../../engine/claude-cli/adapter'
import type { Engine } from '../../engine/port'
import { buildKit } from './e2e-kit'

/**
 * Spec 101 with the real CLI: `MW_REAL_CLAUDE=/path/to/claude pnpm vitest run tokens.real`. One long chat; writes the tokens of every turn to `MW_TOKENS_OUT` and checks that nothing said early is lost.
 */
const path = process.env['MW_REAL_CLAUDE']
const CHAT = [
  'I want a 20 second vertical video for people who forget to drink water. The mascot is a cactus called Bruno. Never use the word "hydration". Main colour is #1F7A8C. Settle the direction now, ask me nothing, and build nothing yet.',
  'Write the script: five scenes, one spoken sentence each, into SCRIPT.md.',
  'Write the page for the film as video/water/index.html: HTML, CSS and one paused GSAP timeline, all five scenes, drawn with SVG, at least 200 lines. Only write the file. Render nothing.',
  'Make the background of scene 2 darker in the page.',
  'Bruno should blink twice in scene 3.',
  'The title of scene 1 is too small. Make it a third bigger.',
  'Change the sentence of scene 4 to "Your plant gets more water than you do." in the script and the page.',
  'Slow the last scene down by half a second and keep the film at 20 seconds.',
  'Make the cactus arms move a little in every scene.',
  'Add a small sun in the corner of scene 1 that turns slowly.',
  'The text of scene 5 should come in word by word.',
  'Give Bruno a small pot with a pattern, in every scene he is in.',
  'Scene 2 feels empty. Add a clock whose hands move fast.',
  'Make the transition from scene 3 to 4 a wipe from left to right.',
  'Add water drops that fall in scene 4, in the main colour.',
  'Bruno should smile at the end of scene 5.',
  'The clock in scene 2 is too big. Make it 20 percent smaller.',
  'Add a thin progress line at the bottom of the whole film.',
  'Check the page for mistakes: every scene has its moves and nothing runs past 20 seconds. Fix what is wrong.',
  'Without changing any file: what is the mascot called, which word did I forbid, what is the main colour, and what does scene 4 say now? Answer in four short lines.',
]

describe.skipIf(!path)('tokens of one chat with the real claude', () => {
  it('keeps what was said and reports the cost', { timeout: 1_500_000 }, async ({ expect }) => {
    const real = createClaudeCliEngine({
      claudePath: async () => path,
      env: () => ({ ...process.env, ANTHROPIC_MODEL: process.env['MW_MODEL'] ?? 'haiku' }),
    })
    const turns: object[] = []
    const engine: Engine = {
      capabilities: real.capabilities,
      async *runTurn(turn) {
        let steps = 0
        // One model for every turn, the one of MW_MODEL: this test is about memory (spec 102 has its own).
        for await (const e of real.runTurn({ ...turn, model: undefined })) {
          if (e.type === 'tool-start') steps++
          if (e.type === 'done') turns.push({ fresh: !turn.engineSessionId, steps, ...e.usage })
          yield e
        }
      },
    }
    const kit = await buildKit([], {
      engines: [engine],
      modules: { pathOf: async () => undefined },
    })
    const id = await kit.create(CHAT[0] ?? '')
    await kit.harness.runner.idle(id)
    for (const text of CHAT.slice(1)) {
      await kit.send(id, text)
      await kit.harness.runner.idle(id)
    }
    const said = (b: ChatBlock): string[] =>
      b.type === 'text' && b.role === 'agent' ? [b.text] : []
    const last = (await kit.blocks(id)).flatMap(said).slice(-2).join('\n')
    const work = join(kit.root, 'data', 'sessions', id, 'work')
    const page = await readFile(join(work, 'video', 'water', 'index.html'), 'utf8')
    const script = await readFile(join(work, 'SCRIPT.md'), 'utf8')
    const out = process.env['MW_TOKENS_OUT']
    if (out) await writeFile(out, JSON.stringify({ turns, last, page }, null, 1))
    expect(turns).toHaveLength(CHAT.length)
    for (const word of ['Bruno', 'hydration', '1F7A8C', 'more water than you do'])
      expect(last.toLowerCase()).toContain(word.toLowerCase())
    expect(script).toContain('more water than you do')
  })
})
