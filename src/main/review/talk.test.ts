import { chmod, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { createClaudeReviewer, reviewArgv } from './claude-reviewer'
import { converse } from './talk'
import { fakeReviewer, fine } from './testing'

const film = [{ text: 'new' }]
const before = { film: [{ text: 'old' }], earlier: [{ n: 1, what: 'x', at: null }] }
const talkOf = (r: ReturnType<typeof fakeReviewer>) =>
  r.reviewer.open('', new AbortController().signal)

describe('the blind comparison', () => {
  it.each([
    [true, 'A', 'this'],
    [true, 'B', 'that'],
    [false, 'A', 'that'],
    [false, 'B', 'this'],
  ] as const)('new first %s, "%s" is better means %s', async (newFirst, pick, better) => {
    const r = fakeReviewer(['A: one\nB: two', `{"better":"${pick}"}`, fine()])
    const out = await converse(await talkOf(r), {
      ...{ film, before, brief: 'brief', generic: [], newFirst },
    })
    expect(out).toMatchObject({ ok: true, better, about: newFirst ? 'one' : 'two' })
    expect(r.words(0)).toMatch(newFirst ? /A\nnew[\s\S]*B\nold/ : /A\nold[\s\S]*B\nnew/)
  })
})

describe('the separate run of the reviewer', () => {
  const claude = async (body: string) => {
    const dir = await mkdtemp(join(tmpdir(), 'mw-reviewer-'))
    const bin = join(dir, 'claude')
    await writeFile(bin, `#!/bin/sh\n${body.replaceAll('$LOG', dir)}\n`)
    await chmod(bin, 0o755)
    const reviewer = createClaudeReviewer({
      claudePath: async () => bin,
      env: () => ({ PATH: process.env['PATH'] }),
    })
    return { dir, reviewer }
  }
  const line = (o: object) => `echo '${JSON.stringify({ type: 'result', ...o })}'`

  it('has no tools, no app connection, no settings and no saved session', () => {
    const a = reviewArgv('You review.')
    const after = (flag: string) => a[a.indexOf(flag) + 1]
    expect(after('--tools')).toBe('')
    expect(after('--mcp-config')).toBe('{"mcpServers":{}}')
    expect(a).toContain('--strict-mcp-config')
    expect(a).toContain('--no-session-persistence')
    expect(after('--setting-sources')).toBe('')
    expect(after('--system-prompt')).toBe('You review.')
    expect(a.join(' ')).not.toMatch(/allowedTools|motionwright/)
  })
  it('keeps one talk over several messages and counts every token', async () => {
    const usage = { input_tokens: 2, cache_read_input_tokens: 5, cache_creation_input_tokens: 10 }
    const { dir, reviewer } = await claude(
      `while read -r l; do echo "$l" >> $LOG/in.txt; ${line({ result: 'ok', usage: { ...usage, output_tokens: 3 } })}; done`,
    )
    const talk = await reviewer.open('s', new AbortController().signal)
    expect(await talk.ask([{ text: 'one' }])).toEqual({
      ...{ ok: true, text: 'ok', tokens: { input: 17, output: 3 } },
    })
    await talk.ask([{ image: { mime: 'image/jpeg', base64: 'AAAA' } }])
    talk.close()
    expect(await readFile(join(dir, 'in.txt'), 'utf8')).toMatch(/one[\s\S]+image\/jpeg/)
  })
  it('tells a usage limit from a failure', async () => {
    const limited = await claude(
      `read -r l; ${line({ is_error: true, result: 'Claude AI usage limit reached' })}`,
    )
    const a = await limited.reviewer.open('s', new AbortController().signal)
    expect(await a.ask([{ text: 'x' }])).toMatchObject({ ok: false, kind: 'limit' })
    const dead = await claude('exit 1')
    const b = await dead.reviewer.open('s', new AbortController().signal)
    expect(await b.ask([{ text: 'x' }])).toMatchObject({ ok: false, kind: 'failed' })
  })
  it('stops at once when the work is stopped', async () => {
    const { reviewer } = await claude('sleep 30')
    const stop = new AbortController()
    const talk = await reviewer.open('s', stop.signal)
    const answer = talk.ask([{ text: 'x' }])
    stop.abort()
    expect(await answer).toMatchObject({ ok: false, kind: 'cancelled' })
  })
})
