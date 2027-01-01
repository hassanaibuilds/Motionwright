import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { buildKit } from './e2e-kit'

describe('the locked terminal in the harness (spec 067)', () => {
  it.runIf(process.platform === 'darwin')(
    'runs a script in the project, lists its changes, and "Go back" undoes them',
    async () => {
      const command = `echo 'console.log(6*7)' > sum.js && node sum.js && echo loud > DIRECTION.md; cat ../session.json`
      // The fake ffmpeg paths of the kit do not exist.
      const modules = { pathOf: async () => undefined }
      const kit = await buildKit(
        [{ tool: 'terminal_run', input: { command } }, { stream: 'Ok.' }],
        {
          modules,
        },
      )
      const id = await kit.create('run it')
      await kit.harness.runner.idle(id)
      const blocks = await kit.blocks(id)
      expect(blocks.find((b) => b.type === 'tool-call')).toMatchObject({
        label: 'Running a script',
        detail: command,
        state: 'done',
      })
      const direction = join(kit.root, 'data', 'sessions', id, 'work', 'DIRECTION.md')
      expect(await readFile(direction, 'utf8')).toBe('loud\n')
      const changes = blocks.find((b) => b.type === 'changes')
      expect(changes?.files.map((f) => f.path)).toEqual(['DIRECTION.md', 'sum.js'])
      await kit.h['project:restore']({ sessionId: id, turnId: changes?.pointId ?? '' })
      expect(await readFile(direction, 'utf8')).not.toBe('loud\n')
    },
  )

  it('does not exist on Windows and Linux', async () => {
    for (const platform of ['win32', 'linux']) {
      const kit = await buildKit([{ stream: 'Ok.' }], { platform })
      await kit.harness.runner.idle(await kit.create('hello'))
      const turn = kit.fake.turns[0]
      expect(turn?.mcp.allowedTools).toContain('studio_search_chat')
      expect(turn?.mcp.allowedTools).not.toContain('terminal_run')
      expect(turn?.systemPrompt).not.toContain('- terminal:')
    }
  })
})
