import { z } from 'zod'

/** How much of the user's Claude plan the app uses (spec 102). */
export const ClaudeUse = z.enum(['balanced', 'saver', 'account'])
export type ClaudeUse = z.infer<typeof ClaudeUse>

export const DEFAULT_CLAUDE_USE: ClaudeUse = 'balanced'

export const CLAUDE_USE_OPTIONS: { value: ClaudeUse; label: string; description: string }[] = [
  {
    value: 'balanced',
    label: 'Balanced',
    description:
      'Claude Opus makes your videos and images. Smaller models do simple work such as searching or cancelling a job.',
  },
  {
    value: 'saver',
    label: 'Save the most',
    description:
      'Claude Sonnet makes your videos and images. Uses about half as much; difficult work may turn out simpler.',
  },
  {
    value: 'account',
    label: "Your account's model",
    description:
      'Everything creative and simple runs on the model your Claude account starts with.',
  },
]

/** How much Claude thinks while it makes something (spec 102). Claude Code's `max` is left out: it can use up a small plan. */
export const ClaudeEffort = z.enum(['low', 'medium', 'high', 'xhigh'])
export type ClaudeEffort = z.infer<typeof ClaudeEffort>

export const DEFAULT_CLAUDE_EFFORT: ClaudeEffort = 'medium'

export const CLAUDE_EFFORT_OPTIONS: { value: ClaudeEffort; label: string }[] = [
  { value: 'low', label: 'Low' },
  { value: 'medium', label: 'Medium (default)' },
  { value: 'high', label: 'High' },
  { value: 'xhigh', label: 'Extra high' },
]
