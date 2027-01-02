import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { Session } from '@shared/sessions'
import { DIRECTOR_GUIDE } from './director-guide'
import { harnessRules } from './rules'

/** Agent profiles with a system prompt. Only the chat agent exists now; sub-agents come later. */
export const AGENT_PROFILES = ['main'] as const

/**
 * File inside the session folder that pins the system prompt for the session's lifetime. The number goes up
 * when the rules change in a way older chats need too (2: the agent edits files itself, spec 066; 3: the locked terminal, spec 067;
 * 4: the director guide, spec 068); those chats then get the new rules on their next turn, and the old file is left unused;
 * 7: fewer steps and fresh starts, spec 101.
 */
export const SYSTEM_PROMPT_FILE = 'system-prompt.7.md'

/**
 * The fixed system prompt (spec 047 AC-12): `harnessRules()`, the director guide, a "Tool packs" heading and
 * one `- <line>` per pack from `Catalog.packLines()`, sorted, duplicates removed. Pure: the same pack lines
 * give the same bytes. `profile` is the session's `Session.profile` (AC-43); any profile other than `main` throws
 * `Error('Unknown agent profile: <profile>')`.
 */
export const buildSystemPrompt = (
  packLines: readonly string[],
  profile: Session['profile'] = 'main',
): string => {
  if (!(AGENT_PROFILES as readonly string[]).includes(profile))
    throw new Error(`Unknown agent profile: ${profile}`)
  const packs = [...new Set(packLines)].sort().map((l) => `- ${l}`)
  return `${harnessRules()}\n\n${DIRECTOR_GUIDE}\n\nTool packs (find their tools with tools_find):\n${packs.join('\n')}\n`
}

const isMissing = (err: unknown): boolean =>
  err instanceof Error && 'code' in err && err.code === 'ENOENT'

/**
 * Returns the session's system prompt, byte-identical for the session's lifetime (spec 047 AC-13,
 * ADR 0021 cache safety). The first call writes `build()` to `<sessionDir>/<SYSTEM_PROMPT_FILE>`; later calls
 * return the file's bytes unchanged even when packs changed since. Rebuilt (session-lost) turns use it too.
 */
export const sessionSystemPrompt = async (
  sessionDir: string,
  build: () => string,
): Promise<string> => {
  const file = join(sessionDir, SYSTEM_PROMPT_FILE)
  try {
    return await readFile(file, 'utf8')
  } catch (err) {
    if (!isMissing(err)) throw err
  }
  const prompt = build()
  try {
    await writeFile(file, prompt, { flag: 'wx' })
    return prompt
  } catch (err) {
    // Another turn wrote it first: its bytes win.
    if (err instanceof Error && 'code' in err && err.code === 'EEXIST')
      return readFile(file, 'utf8')
    throw err
  }
}
