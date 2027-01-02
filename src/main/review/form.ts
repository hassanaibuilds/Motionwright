import { ReviewAnswer } from '@shared/review'

export type Parsed = { ok: true; answer: ReviewAnswer } | { ok: false; why: string }

/** Reads the form out of the reviewer's text: the outermost `{…}`. Anything that does not fit is refused. */
export function parseAnswer(text: string): Parsed {
  const from = text.indexOf('{')
  const to = text.lastIndexOf('}')
  if (from < 0 || to < from) return { ok: false, why: 'There is no JSON object.' }
  let raw: unknown
  try {
    raw = JSON.parse(text.slice(from, to + 1))
  } catch {
    return { ok: false, why: 'The JSON cannot be read.' }
  }
  const r = ReviewAnswer.safeParse(raw)
  if (r.success) return { ok: true, answer: r.data }
  const why = r.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`)
  return { ok: false, why: why.join('; ') }
}
