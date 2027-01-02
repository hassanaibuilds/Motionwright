import { modelArgs } from '../../claude/models'
import type { ModelChoice } from '../../claude/models'
import { ALLOWED_FILE_RULES, DENIED_FILE_RULES, FILE_TOOLS, READ_TOOLS } from './file-access'

/** Built-in Claude Code tools denied by name as a further barrier (ADR 0020, 0033). */
export const DENIED_BUILTIN_TOOLS = [
  'Bash',
  'NotebookEdit',
  'WebFetch',
  'WebSearch',
  'Task',
] as const

export type ArgvInput = {
  /** Existing CLI session to continue (`--resume`). */
  resumeId?: string
  /** Id for a new CLI session (`--session-id`); used only when `resumeId` is absent. */
  newSessionId: string
  mcpConfigPath: string
  systemPromptPath: string
  /** MCP server name, `motionwright`. */
  serverName: string
  /** Tool names without prefix that the engine may call this turn. */
  allowedTools: readonly string[]
  /** The account's own model when absent. */
  model?: ModelChoice
  /** Reads files but never writes them, and leaves no saved session (spec 102). */
  errand?: boolean
}

/** `mcp__<server>__<name>` for one tool. */
export const qualifiedToolName = (serverName: string, tool: string): string =>
  `mcp__${serverName}__${tool}`

/**
 * Arguments for one turn (spec 047 AC-1..AC-3, spec 066): stream-json in and out with partial messages, only
 * the file tools of Claude Code, kept inside the working folder twice (permission rules and `--restricted`),
 * deny-by-default permissions, no user settings or slash commands, only our MCP server, and an
 * `--allowedTools` list naming each app tool as `mcp__<server>__<name>` (never a wildcard).
 * Our rules replace the general prompt of Claude Code (spec 101): it was about 3,300 tokens in every call, for
 * work on code. `--safe-mode` is not used because it also drops our MCP server (verified on CLI 2.1.337); CLAUDE.md
 * files are switched off through the env (adapter.ts).
 */
export const buildArgv = (input: ArgvInput): string[] => [
  '-p',
  '--input-format',
  'stream-json',
  '--output-format',
  'stream-json',
  '--verbose',
  '--include-partial-messages',
  ...(input.resumeId ? ['--resume', input.resumeId] : ['--session-id', input.newSessionId]),
  '--restricted',
  '--tools',
  (input.errand ? READ_TOOLS : FILE_TOOLS).join(','),
  '--permission-mode',
  'dontAsk',
  '--setting-sources',
  '',
  '--disable-slash-commands',
  '--strict-mcp-config',
  '--mcp-config',
  input.mcpConfigPath,
  '--allowedTools',
  [
    ...(input.errand ? [] : ALLOWED_FILE_RULES),
    ...input.allowedTools.map((t) => qualifiedToolName(input.serverName, t)),
  ].join(','),
  '--disallowedTools',
  [...DENIED_BUILTIN_TOOLS, ...DENIED_FILE_RULES].join(','),
  '--system-prompt-file',
  input.systemPromptPath,
  ...modelArgs(input.model),
  ...(input.errand ? ['--no-session-persistence'] : []),
]
