import type { ClaudeUse } from '@shared/claude-use'

/** What a call to Claude is for. */
export type ClaudeJob = 'direct' | 'review' | 'chore' | 'sort' | 'search'

export type ModelChoice = {
  /** An alias of Claude Code, so a newer model of the same size is used by itself. */
  model: 'opus' | 'sonnet' | 'haiku'
  effort: 'low' | 'medium' | 'high'
  /** Answers when the account does not have the model or it is overloaded. */
  fallback: 'opus' | 'sonnet' | 'haiku'
}

const OPUS: ModelChoice = { model: 'opus', effort: 'medium', fallback: 'sonnet' }
const SONNET: ModelChoice = { model: 'sonnet', effort: 'medium', fallback: 'opus' }
const HAIKU: ModelChoice = { model: 'haiku', effort: 'medium', fallback: 'sonnet' }
const QUICK: ModelChoice = { ...HAIKU, effort: 'low' }

/**
 * The one place that says which model does what (spec 102, ADR 0038). `medium` is Claude Code's own default.
 * The reviewer was measured with Sonnet (`docs/research/reviewer-calibration.md`). Undefined: the account's model.
 */
const TABLE: Record<ClaudeUse, Record<ClaudeJob, ModelChoice | undefined>> = {
  balanced: { direct: OPUS, review: SONNET, chore: HAIKU, sort: QUICK, search: QUICK },
  saver: { direct: SONNET, review: SONNET, chore: HAIKU, sort: QUICK, search: QUICK },
  // The search call only passes the words on; the model changes nothing in what is found.
  account: {
    direct: undefined,
    review: undefined,
    chore: undefined,
    sort: undefined,
    search: QUICK,
  },
}

export const modelFor = (use: ClaudeUse, job: ClaudeJob): ModelChoice | undefined => TABLE[use][job]

/** The flags of Claude Code for a choice; none for the account's own model. */
export const modelArgs = (c: ModelChoice | undefined): string[] =>
  c ? ['--model', c.model, '--effort', c.effort, '--fallback-model', c.fallback] : []

/**
 * For calls that end within a minute: what Claude stores is kept 5 minutes instead of an hour, which costs
 * 1.25 times the input price instead of 2.
 */
export const SHORT_CACHE: NodeJS.ProcessEnv = { FORCE_PROMPT_CACHING_5M: '1' }
