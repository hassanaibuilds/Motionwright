import type { ModelImage } from '../engine/port'

/** One message to the reviewer, in order: words and pictures. */
export type Part = { text: string } | { image: ModelImage }

export type Reply =
  | { ok: true; text: string; tokens: { input: number; output: number } }
  | { ok: false; kind: 'limit' | 'failed' | 'cancelled'; message: string; until?: string }

/** One short talk with a reviewer that remembers only what it was told here. */
export type Talk = { ask: (parts: Part[]) => Promise<Reply>; close: () => void }

/** A second agent that did not make the film (ADR 0003, 0035): no tools, no files, no saved session. */
export type Reviewer = { open: (system: string, signal: AbortSignal) => Promise<Talk> }

/** What the runners need for a review; without it a film stays "Not reviewed". */
export type ReviewDeps = {
  reviewer: Reviewer
  /** What the user wrote in a chat, oldest first. */
  userTexts: (sessionId: string) => Promise<string[]>
}
