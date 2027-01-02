import { PROTECTED_FOLDERS } from '../../project/paths'

/** Claude Code's own file tools the director gets (ADR 0033). No shell: that comes with the locked terminal. */
export const FILE_TOOLS = ['Read', 'Edit', 'Write', 'Glob', 'Grep'] as const

/** What is left of them for a chore (spec 102). */
export const READ_TOOLS = ['Read', 'Glob', 'Grep'] as const

/**
 * `Edit(...)` covers every built-in tool that writes files; paths are relative to the working folder. Reads
 * inside it need no rule, and under `dontAsk` everything outside is refused. Never allow a bare `Read` or
 * `Edit`: that would approve paths outside the folder.
 */
export const ALLOWED_FILE_RULES = ['Edit(./**)'] as const

/** Files the agent must make with the app's tools: writing text into them would only break them. */
const MEDIA = [
  ...['mp4', 'mov', 'webm', 'mkv', 'mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'],
  ...['png', 'jpg', 'jpeg', 'webp', 'gif', 'pdf', 'ttf', 'otf', 'woff', 'woff2'],
]

export const DENIED_FILE_RULES: readonly string[] = [
  ...MEDIA.map((ext) => `Edit(./**/*.${ext})`),
  ...PROTECTED_FOLDERS.map((dir) => `Edit(./**/${dir}/**)`),
]
