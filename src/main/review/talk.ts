import { z } from 'zod'
import type { Review, ReviewAnswer } from '@shared/review'
import type { Parsed } from './form'
import { parseAnswer } from './form'
import type { Part, Reply, Talk } from './port'
import { ABOUT_ONE, ABOUT_TWO, AGAIN, formRequest, WHICH_BETTER } from './prompt'
import type { Earlier } from './prompt'

export type Outcome =
  | {
      ok: true
      about: string
      answer: ReviewAnswer
      better?: 'this' | 'that' | 'same'
      tokens: { input: number; output: number }
    }
  /** `again`: nothing was said against the film, so one more try is fair. */
  | { ok: false; review: Review; again?: boolean }

export type Ask = {
  film: Part[]
  /** The version before, for a blind comparison, and what was wrong with it. */
  before?: { film: Part[]; earlier: Earlier[] }
  brief: string
  generic: string[]
  /** True: the new version is shown as A. */
  newFirst: boolean
}

const Better = z.object({ better: z.enum(['A', 'B', 'same']) })
/** When the limit does not say when it resets. */
const LATER_MS = 3_600_000

const none = (why: string): Extract<Outcome, { ok: false }> => ({
  ok: false,
  review: { status: 'none', why: why.slice(0, 300) },
})

class Stopped extends Error {
  constructor(readonly reply: Extract<Reply, { ok: false }>) {
    super(reply.message)
  }
}

/**
 * The conversation in its fixed order (spec 070): the frames and one sentence about them, then the request, then the
 * blind choice between two versions when there are two, and the form last. One more try for a bad form.
 */
export async function converse(talk: Talk, o: Ask): Promise<Outcome> {
  const tokens = { input: 0, output: 0 }
  const ask = async (parts: Part[]): Promise<string> => {
    const r = await talk.ask(parts)
    if (!r.ok) throw new Stopped(r)
    tokens.input += r.tokens.input
    tokens.output += r.tokens.output
    return r.text
  }
  const text = (t: string): Part => ({ text: t })
  const mine = o.newFirst ? 'A' : 'B'
  try {
    let about: string
    let better: 'this' | 'that' | 'same' | undefined
    let first = [text(o.brief)]
    if (o.before) {
      const [a, b] = o.newFirst ? [o.film, o.before.film] : [o.before.film, o.film]
      const both = await ask([
        ...[text('Version A'), ...a, text('Version B'), ...b],
        text(ABOUT_TWO),
      ])
      about = new RegExp(`^\\W*${mine}\\W*:\\s*(.+)$`, 'm').exec(both)?.[1] ?? both
      const said = await ask([text(o.brief), text(WHICH_BETTER)])
      const pick = /"better"\s*:\s*"(A|B|same)"/.exec(said)?.[1]
      const choice = Better.safeParse({ better: pick })
      if (choice.success)
        better =
          choice.data.better === 'same' ? 'same' : choice.data.better === mine ? 'this' : 'that'
      first = []
    } else about = await ask([...o.film, text(ABOUT_ONE)])
    const request = formRequest({
      generic: o.generic,
      earlier: o.before?.earlier ?? [],
      ...(o.before ? { which: mine } : {}),
    })
    let parsed: Parsed = parseAnswer(await ask([...first, text(request)]))
    if (!parsed.ok) parsed = parseAnswer(await ask([text(AGAIN(parsed.why))]))
    if (!parsed.ok) return none('The reviewer gave no usable answer.')
    return {
      ...{ ok: true, about: about.trim().slice(0, 600), answer: parsed.answer, tokens },
      ...(better ? { better } : {}),
    }
  } catch (e) {
    if (!(e instanceof Stopped)) throw e
    if (e.reply.kind !== 'limit') return { ...none(e.reply.message), again: true }
    const until = e.reply.until ?? new Date(Date.now() + LATER_MS).toISOString()
    return { ok: false, review: { status: 'waiting', for: 'limit', until } }
  }
}
