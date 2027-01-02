import { describe, expect, it } from 'vitest'
import { buildArgv, DENIED_BUILTIN_TOOLS, qualifiedToolName } from './argv'
import type { ArgvInput } from './argv'

const base: ArgvInput = {
  newSessionId: 'new-id',
  mcpConfigPath: '/tmp/t/mcp.json',
  systemPromptPath: '/tmp/t/system.md',
  serverName: 'motionwright',
  allowedTools: ['studio_ask', 'tools_find', 'video_render'],
}
const after = (a: string[], flag: string): string | undefined => a[a.indexOf(flag) + 1]

describe('claude-cli argv', () => {
  it('AC-1 starts a new session with --session-id and never --resume', () => {
    const a = buildArgv(base)
    expect(after(a, '--session-id')).toBe('new-id')
    expect(a).not.toContain('--resume')
  })

  it('AC-1 continues an engine session with --resume and never --session-id', () => {
    const a = buildArgv({ ...base, resumeId: 'old-id' })
    expect(after(a, '--resume')).toBe('old-id')
    expect(a).not.toContain('--session-id')
  })

  it('AC-2 streams json in and out with partial messages', () => {
    const a = buildArgv(base)
    expect(a[0]).toBe('-p')
    expect(after(a, '--input-format')).toBe('stream-json')
    expect(after(a, '--output-format')).toBe('stream-json')
    expect(a).toContain('--verbose')
    expect(a).toContain('--include-partial-messages')
  })

  it('AC-2 allows only the file tools, no settings or slash commands, and only our MCP config', () => {
    const a = buildArgv(base)
    expect(after(a, '--tools')).toBe('Read,Edit,Write,Glob,Grep')
    expect(a).toContain('--restricted')
    expect(after(a, '--permission-mode')).toBe('dontAsk')
    expect(after(a, '--setting-sources')).toBe('')
    expect(a).toContain('--disable-slash-commands')
    expect(a).toContain('--strict-mcp-config')
    expect(after(a, '--mcp-config')).toBe('/tmp/t/mcp.json')
    expect(after(a, '--system-prompt-file')).toBe('/tmp/t/system.md')
  })

  it('AC-2 never uses flags that skip permissions or drop the MCP server', () => {
    const joined = buildArgv(base).join(' ')
    expect(joined).not.toMatch(/dangerously|bypass/i)
    expect(joined).not.toContain('--safe-mode')
  })

  it('AC-3 allows exactly the turn tools by qualified name, without a wildcard', () => {
    const a = buildArgv(base)
    const allowed = (after(a, '--allowedTools') ?? '').split(/[ ,]+/).filter(Boolean)
    expect(allowed).toEqual([
      'Edit(./**)',
      'mcp__motionwright__studio_ask',
      'mcp__motionwright__tools_find',
      'mcp__motionwright__video_render',
    ])
    expect(allowed.filter((t) => t.startsWith('mcp__')).join()).not.toContain('*')
  })

  it('AC-3 qualifies a tool name with the server', () => {
    expect(qualifiedToolName('motionwright', 'logo_make')).toBe('mcp__motionwright__logo_make')
  })

  it('AC-3 denies shell, web and agent built-ins explicitly', () => {
    const denied = after(buildArgv(base), '--disallowedTools') ?? ''
    for (const t of DENIED_BUILTIN_TOOLS) expect(denied).toContain(t)
    expect(denied).toContain('Bash')
  })

  it('spec 066 never approves a file tool without a folder, and keeps media and renders off limits', () => {
    const a = buildArgv(base)
    const allowed = (after(a, '--allowedTools') ?? '').split(',')
    for (const t of ['Read', 'Edit', 'Write']) expect(allowed).not.toContain(t)
    const denied = (after(a, '--disallowedTools') ?? '').split(',')
    for (const r of ['Edit(./**/*.mp4)', 'Edit(./**/*.woff2)', 'Edit(./**/renders/**)'])
      expect(denied).toContain(r)
  })

  it('spec 102 names the model and what answers when it is not there', () => {
    expect(buildArgv(base)).not.toContain('--model')
    const a = buildArgv({ ...base, model: { model: 'opus', effort: 'medium', fallback: 'sonnet' } })
    expect(after(a, '--model')).toBe('opus')
    expect(after(a, '--effort')).toBe('medium')
    expect(after(a, '--fallback-model')).toBe('sonnet')
  })

  it('spec 102 lets a chore read files only and keeps no session of it', () => {
    const a = buildArgv({ ...base, errand: true })
    expect(after(a, '--tools')).toBe('Read,Glob,Grep')
    expect(after(a, '--allowedTools')).not.toMatch(/Edit|Write/)
    expect(a).toContain('--no-session-persistence')
  })
})
