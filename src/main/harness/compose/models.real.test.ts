import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, it } from 'vitest'
import { ClaudeUse } from '@shared/claude-use'
import type { ChatBlock } from '@shared/chat-blocks'
import { createClaudeCliEngine } from '../../engine/claude-cli/adapter'
import type { Engine } from '../../engine/port'
import { buildKit } from './e2e-kit'

/**
 * Spec 102 with the real CLI: a chat that mixes creative work and chores.
 * `MW_REAL_CLAUDE=<claude> MW_USE=balanced|saver|account MW_MODELS_OUT=<file> pnpm vitest run models.real`.
 */
const path = process.env['MW_REAL_CLAUDE']
const use = ClaudeUse.parse(process.env['MW_USE'] ?? 'balanced')
const CHAT = [
  'I want a 15 second vertical video for people who forget to drink water. The mascot is a cactus called Bruno. Never use the word "hydration". Main colour is #1F7A8C. Settle the direction now, ask me nothing, and build nothing yet.',
  'Write the page for the film as video/water/index.html: HTML, CSS and one paused GSAP timeline, three scenes, drawn with SVG, about 120 lines. Only write the file. Render nothing.',
  'which voices do I have?',
  'Make the background of scene 2 darker in the page.',
  'list my brand kits',
  'remember that I always want subtitles in yellow',
  'Scene 3 feels empty. Add a clock whose hands move fast.',
  'are any jobs running?',
  'show me all outputs of this chat',
  'Make the title 20 percent bigger.',
  'Without changing any file: what is the mascot called, which word did I forbid, what is the main colour, and what did I ask you to remember about subtitles? Answer in four short lines.',
]

describe.skipIf(!path)('a mixed chat with the real claude', () => {
  it('uses the right model and forgets nothing', { timeout: 900_000 }, async ({ expect }) => {
    const real = createClaudeCliEngine({
      claudePath: async () => path,
      env: () => ({ ...process.env }),
    })
    const turns: object[] = []
    const engine: Engine = {
      capabilities: real.capabilities,
      async *runTurn(turn) {
        const started = Date.now()
        let steps = 0
        for await (const e of real.runTurn(turn)) {
          if (e.type === 'tool-start') steps++
          if (e.type === 'done')
            turns.push({
              ...{ said: turn.prompt.slice(-60), model: turn.model?.model, errand: turn.errand },
              ...{ steps, seconds: (Date.now() - started) / 1000, ...e.usage },
            })
          yield e
        }
      },
    }
    const kit = await buildKit([], {
      engines: [engine],
      modules: { pathOf: async () => undefined },
      engineSetup: { getStatus: async () => ({ state: 'ready', path }) } as never,
    })
    await kit.settings.update({ claudeUse: use })
    const id = await kit.create(CHAT[0] ?? '')
    await kit.harness.runner.idle(id)
    for (const text of CHAT.slice(1)) {
      await kit.send(id, text)
      await kit.harness.runner.idle(id)
    }
    const blocks = await kit.blocks(id)
    const said = (b: ChatBlock): string[] => (b.type === 'text' ? [`${b.role}: ${b.text}`] : [])
    const chat = blocks.flatMap(said)
    const page = join(kit.root, 'data', 'sessions', id, 'work', 'video', 'water', 'index.html')
    const html = await readFile(page, 'utf8')
    const out = process.env['MW_MODELS_OUT']
    if (out) await writeFile(out, JSON.stringify({ use, turns, chat, page: html }, null, 1))
    const last = chat.at(-1)?.toLowerCase() ?? ''
    for (const word of ['bruno', 'hydration', '1f7a8c', 'yellow']) expect(last).toContain(word)
    const errands = turns.filter((t) => 'errand' in t && t.errand).length
    if (use === 'account') expect(errands).toBe(0)
    else expect(errands).toBeGreaterThanOrEqual(3)
  })
})
