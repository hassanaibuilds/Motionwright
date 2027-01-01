import { describe, expect, it } from 'vitest'
import { DETAIL_MAX, RESULT_SUMMARY_MAX } from '@shared/tools/manifest'
import { TerminalOffError } from '../../../terminal'
import type { LockedResult, TerminalCommand } from '../../../terminal'
import { mkdtemp } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ToolContext } from '../../types'
import { TerminalRunInput, createTerminalRun } from './run'

async function call(answer: LockedResult | Error, input: unknown = { command: 'ls' }) {
  const seen: TerminalCommand[] = []
  const tool = createTerminalRun({
    run: async (cmd) => {
      seen.push(cmd)
      if (answer instanceof Error) throw answer
      return answer
    },
  })
  const sessionDir = await mkdtemp(join(tmpdir(), 'mw-term-tool-'))
  const signal = new AbortController().signal
  const ctx = { sessionDir, signal } as unknown as ToolContext
  return { out: await tool.run(TerminalRunInput.parse(input), ctx), seen, sessionDir, signal }
}

describe('terminal_run', () => {
  it('runs in the project folder with the time limit and the stop signal of the turn', async () => {
    const { seen, sessionDir, signal } = await call({ code: 0, output: '' })
    expect(seen).toEqual([
      { projectDir: join(sessionDir, 'work'), command: 'ls', timeoutMs: 60_000, signal },
    ])
    expect(
      (await call({ code: 0, output: '' }, { command: 'x', timeoutSeconds: 300 })).seen,
    ).toMatchObject([{ timeoutMs: 300_000 }])
  })

  it('refuses an empty command and more than 300 seconds', () => {
    for (const bad of [
      { command: ' ' },
      { command: 'a\0b' },
      { command: 'a', timeoutSeconds: 301 },
    ])
      expect(TerminalRunInput.safeParse(bad).success).toBe(false)
  })

  it('gives the exit code and the output, long output in detail', async () => {
    expect((await call({ code: 2, output: 'no such file' })).out).toMatchObject({
      status: 'ok',
      summary: 'Exit code 2.\nno such file',
    })
    const { out } = await call({ code: 0, output: 'x'.repeat(18_050) })
    expect(out).toMatchObject({ status: 'ok', detail: 'x'.repeat(18_050) })
    expect(18_050).toBeLessThan(DETAIL_MAX)
  })

  it('names the limit that stopped it, with the end of the output', async () => {
    const { out } = await call({
      code: undefined,
      stopped: 'time',
      output: `${'a'.repeat(9000)}end`,
    })
    expect(out).toMatchObject({ status: 'error', fix: expect.stringContaining('timeoutSeconds') })
    const text = out.status === 'error' ? out.error : ''
    expect(text).toMatch(/^It took too long, so it was stopped\.[^]*end$/)
    expect(text.length).toBeLessThanOrEqual(RESULT_SUMMARY_MAX)
  })

  it('says the terminal is off when the lock fails', async () => {
    const { out } = await call(new TerminalOffError('a command could reach the network'))
    expect(out).toMatchObject({ status: 'error', error: expect.stringContaining('is off') })
  })
})
