import { tmpdir } from 'node:os'
import { modelArgs, SHORT_CACHE } from '../../claude/models'
import type { ModelChoice } from '../../claude/models'
import { spawnCleanupRunner } from '../../dictation/cleanup/runner'
import type { CleanupRunner } from '../../dictation/cleanup/runner'
import { SORTER } from './helper-prompt'

/** Longer than this and the director simply takes the message. */
const TIMEOUT_MS = 6_000

export const sortArgv = (model: ModelChoice): string[] => [
  '-p',
  ...['--output-format', 'text'],
  '--no-session-persistence',
  ...['--tools', ''],
  ...['--permission-mode', 'dontAsk'],
  ...['--setting-sources', ''],
  '--disable-slash-commands',
  '--strict-mcp-config',
  ...['--mcp-config', JSON.stringify({ mcpServers: {} })],
  ...['--system-prompt', SORTER],
  ...modelArgs(model),
]

type Deps = {
  claudePath: () => Promise<string | undefined>
  env: () => NodeJS.ProcessEnv
  model: ModelChoice
  run?: CleanupRunner
}

/** Asks the small model whether a message is a chore (spec 102). Anything but a clear yes is no. */
export const createSorter =
  ({ claudePath, env, model, run = spawnCleanupRunner }: Deps) =>
  async (text: string, signal: AbortSignal): Promise<boolean> => {
    try {
      const bin = await claudePath()
      if (!bin) return false
      const r = await run({
        ...{ bin, argv: sortArgv(model), cwd: tmpdir() },
        env: {
          ...env(),
          CLAUDE_CODE_DISABLE_CLAUDE_MDS: '1',
          CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1',
          ...SHORT_CACHE,
        },
        stdin: `Newest message, as a JSON string:\n${JSON.stringify(text)}`,
        signal: AbortSignal.any([signal, AbortSignal.timeout(TIMEOUT_MS)]),
      })
      return r.ok && r.stdout.trim() === 'CHORE'
    } catch {
      return false
    }
  }
