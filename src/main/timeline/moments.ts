import type { Times } from '@shared/timeline'

/** Frames in one sheet. */
export const MAX_MOMENTS = 24
const AFTER_REVEAL = 0.3
const AROUND = 0.25
/** Two moments closer than this show the same picture. */
const SAME = 0.1
/** The very last frame may be black. */
const LAST = 0.05

export type Moment = { seconds: number; label: string }

/**
 * The moments worth looking at (R&D 4.1): just after each reveal, before, during and after each transition,
 * around each action, each scene, and the first and last frame. What does not fit is named, never dropped
 * silently: single scenes go first, because their events show them too.
 */
export function pickMoments(t: Times, max = MAX_MOMENTS): { shown: Moment[]; left: Moment[] } {
  const ranked: (Moment & { rank: number })[] = [
    { seconds: 0, label: 'first frame', rank: 0 },
    { seconds: t.seconds - LAST, label: 'last frame', rank: 0 },
  ]
  const add = (rank: number, seconds: number, label: string) =>
    ranked.push({ seconds, label, rank })
  for (const e of t.events) {
    const until = e.until ?? e.at
    if (e.kind === 'reveal') add(1, e.at + AFTER_REVEAL, `${e.id} is there`)
    if (e.kind === 'transition') {
      add(2, e.at - AROUND, `before ${e.id}`)
      add(1, (e.at + until) / 2 + (until === e.at ? 0.1 : 0), `during ${e.id}`)
      add(2, until + AROUND, `after ${e.id}`)
    }
    if (e.kind === 'action') {
      add(2, e.at - AROUND, `before ${e.id}`)
      add(1, until + AROUND, `after ${e.id}`)
    }
  }
  for (const s of t.scenes) add(3, s.start + AFTER_REVEAL, `scene ${s.id}`)
  const end = Math.max(0, t.seconds - LAST)
  const unique: typeof ranked = []
  for (const m of ranked.sort((a, b) => a.rank - b.rank)) {
    const seconds = Math.round(Math.min(end, Math.max(0, m.seconds)) * 1000) / 1000
    if (!unique.some((u) => Math.abs(u.seconds - seconds) < SAME)) unique.push({ ...m, seconds })
  }
  const inOrder = (list: typeof ranked): Moment[] =>
    list.sort((a, b) => a.seconds - b.seconds).map(({ seconds, label }) => ({ seconds, label }))
  return { shown: inOrder(unique.slice(0, max)), left: inOrder(unique.slice(max)) }
}
