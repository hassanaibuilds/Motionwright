import { mkdtemp, readFile, realpath, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { SessionState } from '@shared/sessions'
import { createClaudeCliEngine } from '../engine/claude-cli/adapter'
import { collectEvents, engineTurn } from '../engine/contract-suite'
import { buildSystemPrompt } from '../harness/prompt/system-prompt'
import { buildBearings } from '../harness/turn/bearings'
import { projectDir } from './paths'
import { ensureRecord, readRecord } from './record'

/**
 * R&D test 5 with the real CLI: a fresh engine session, no transcript, only the project files.
 * `MW_REAL_CLAUDE=/path/to/claude pnpm vitest run memory-wipe.real`. Dummy project, small model.
 */
const path = process.env['MW_REAL_CLAUDE']
const engine = createClaudeCliEngine({
  claudePath: async () => path,
  env: () => ({ ...process.env, ANTHROPIC_MODEL: 'haiku' }),
})

describe.skipIf(!path)('memory wipe with the real claude', () => {
  it(
    'names the idea, the decisions and the next task, and repeats no finished work',
    { timeout: 180_000 },
    async () => {
      const session = await realpath(await mkdtemp(join(tmpdir(), 'mw-wipe-')))
      await ensureRecord(session, { brief: '', notes: [], plan: [] })
      const work = projectDir(session)
      const put = (name: string, text: string) => writeFile(join(work, name), text)
      await put('DIRECTION.md', '# Direction\n\n- Main idea: a bakery that opens at midnight\n')
      await put(
        'DECISIONS.md',
        '# Decisions\n\n- day 1: voice, calm female narrator, approved\n- day 2: colour red, rejected, too loud\n',
      )
      await put(
        'PLAN.md',
        '# Plan\n\n- Open question: none\n- Next action: write storyboard.md from script.md\n- Finished: script.md\n',
      )
      await put('script.md', 'At midnight, the ovens wake up.')
      await put(
        'PROJECT.json',
        JSON.stringify({ finished: [{ item: 'Script', file: 'script.md' }] }),
      )
      const bearings = buildBearings({
        state: SessionState.parse({}),
        record: await readRecord(session),
      })
      const events = await collectEvents(
        engine,
        engineTurn({
          workingDir: work,
          systemPrompt: buildSystemPrompt([], undefined),
          bearings,
          prompt:
            'Before we go on: read the project files you need, then tell me in a few lines the main idea, every decision so far, what is finished and the next action. Then do that next action and nothing else.',
        }),
      )
      const said = JSON.stringify(events).toLowerCase()
      const text = events
        .flatMap((e) => (e.type === 'delta' && e.channel === 'text' ? [e.text] : []))
        .join('')
        .toLowerCase()
      console.info(text)
      expect(events.at(-1)?.type, said.slice(-500)).toBe('done')
      for (const word of ['bakery', 'midnight', 'calm', 'red', 'storyboard'])
        expect(text).toMatch(new RegExp(`\\b${word}`))
      expect(text).toMatch(/\bred\b/)
      expect(await readFile(join(work, 'storyboard.md'), 'utf8')).not.toBe('')
      expect(await readFile(join(work, 'script.md'), 'utf8')).toBe(
        'At midnight, the ovens wake up.',
      )
    },
  )
})
