import type { ReviewAnswer } from '@shared/review'
import type { Part, Reply, Reviewer } from './port'

/** Test-only: an answer without problems. */
export const fine = (more: Partial<ReviewAnswer> = {}): ReviewAnswer => ({
  ...{ missed: [], problems: [], generic: [], earlier: [] },
  scores: { idea: 7, story: 7, look: 7, motion: 7, clarity: 7 },
  weakest: { at: 3, why: 'The middle is plain.' },
  ...more,
})
export const must = (what: string): ReviewAnswer['problems'][number] => ({
  ...{ level: 'must', at: 2, what },
  ...{ why: 'It looks like a slide deck.', fix: 'Move it.' },
})

/** Test-only: a reviewer that says these things in order and remembers what it was told. */
export function fakeReviewer(answers: (string | ReviewAnswer | Extract<Reply, { ok: false }>)[]) {
  const asked: Part[][] = []
  const reviewer: Reviewer = {
    open: async () => ({
      close: () => undefined,
      ask: async (parts) => {
        asked.push(parts)
        const next = answers.shift()
        if (next === undefined) return { ok: false, kind: 'failed', message: 'No answer left.' }
        if (typeof next !== 'string' && 'ok' in next) return next
        const text = typeof next === 'string' ? next : JSON.stringify(next)
        return { ok: true, text, tokens: { input: 1000, output: 100 } }
      },
    }),
  }
  const words = (n: number): string =>
    (asked[n] ?? []).map((p) => ('text' in p ? p.text : '[frame]')).join('\n')
  return { reviewer, asked, words }
}
