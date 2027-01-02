import { spawn } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import { createInterface } from 'node:readline'
import { modelArgs, SHORT_CACHE } from '../claude/models'
import type { ModelChoice } from '../claude/models'
import { classifyFailure, redact } from '../engine/claude-cli/failure'
import { createStreamParser } from '../engine/claude-cli/stream'
import type { Part, Reply, Reviewer } from './port'

/**
 * Arguments for the reviewer's own `claude` run (spec 070): no tools at all, no MCP server, no settings, no
 * saved session, and its own system prompt instead of the director's.
 */
export const reviewArgv = (system: string, model?: ModelChoice): string[] => [
  '-p',
  ...['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'],
  '--no-session-persistence',
  ...['--tools', ''],
  ...['--permission-mode', 'dontAsk'],
  ...['--setting-sources', ''],
  '--disable-slash-commands',
  '--strict-mcp-config',
  ...['--mcp-config', JSON.stringify({ mcpServers: {} })],
  ...['--system-prompt', system],
  ...modelArgs(model),
]

const content = (p: Part): object =>
  'text' in p
    ? { type: 'text', text: p.text }
    : {
        type: 'image',
        source: { type: 'base64', media_type: p.image.mime, data: p.image.base64 },
      }

type Deps = {
  /** Path of the user's `claude`, or undefined when it is not ready. */
  claudePath: () => Promise<string | undefined>
  env: () => NodeJS.ProcessEnv
  /** The account's model when absent. */
  model?: () => ModelChoice | undefined
  /** For one answer. */
  timeoutMs?: number
}

const failed = (message: string): Reply => ({ ok: false, kind: 'failed', message })

/** The reviewer on the user's own Claude CLI (ADR 0004): one process per review, answers one at a time. */
export const createClaudeReviewer = (d: Deps): Reviewer => ({
  open: async (system, outer) => {
    const bin = await d.claudePath()
    if (!bin || outer.aborted)
      return {
        ask: async () =>
          outer.aborted
            ? { ok: false, kind: 'cancelled', message: 'Cancelled' }
            : failed('Claude Code is not installed or not signed in.'),
        close: () => undefined,
      }
    const child = spawn(bin, reviewArgv(system, d.model?.()), {
      cwd: tmpdir(),
      env: {
        ...d.env(),
        CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
        CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
        ...SHORT_CACHE,
      },
      stdio: ['pipe', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let waiting: ((r: Reply) => void) | undefined
    let stderr = ''
    const answer = (r: Reply): void => {
      waiting?.(r)
      waiting = undefined
    }
    const fail = (raw: string): void => {
      const e = classifyFailure(redact(raw, homedir()))
      const until = e.failure?.resetAt
      answer({
        ...{ ok: false, kind: e.code === 'limit' ? 'limit' : 'failed', message: e.message },
        ...(until ? { until } : {}),
      })
    }
    const parse = createStreamParser()
    const lines = createInterface({ input: child.stdout })
    lines.on('line', (line) => {
      for (const e of parse(line)) {
        if (e.type !== 'result') continue
        const u = e.usage
        const input = (u?.inputTokens ?? 0) + (u?.cachedTokens ?? 0) + (u?.storedTokens ?? 0)
        if (e.isError) fail(e.message)
        else answer({ ok: true, text: e.message, tokens: { input, output: u?.outputTokens ?? 0 } })
      }
    })
    child.stderr.on('data', (b: Buffer) => (stderr = (stderr + b.toString()).slice(-2000)))
    child.stdin.on('error', () => undefined)
    child.on('error', (e) => fail(String(e)))
    child.on('close', () => fail(stderr.trim() || 'The reviewer stopped without an answer.'))
    const close = (): void => {
      outer.removeEventListener('abort', close)
      lines.close()
      child.kill()
      child.stdout.destroy() // do not wait for grandchildren that keep the pipes open
      child.stderr.destroy()
      answer(
        outer.aborted
          ? { ok: false, kind: 'cancelled', message: 'Cancelled' }
          : failed('The review was closed.'),
      )
    }
    outer.addEventListener('abort', close, { once: true })
    return {
      close,
      ask: (parts) =>
        new Promise<Reply>((resolve) => {
          if (child.exitCode !== null || child.killed)
            return resolve(failed('The reviewer has stopped.'))
          const timer = setTimeout(
            () => answer(failed('The reviewer took too long.')),
            d.timeoutMs ?? 300_000,
          )
          waiting = (r) => {
            clearTimeout(timer)
            resolve(r)
          }
          const message = { role: 'user', content: parts.map(content) }
          child.stdin.write(`${JSON.stringify({ type: 'user', message })}\n`)
        }),
    }
  },
})
