import type { At } from '@shared/timeline'

/*
 * The word matching follows `lib/components/cues.ts` of digitalsamba/agent-video-toolkit
 * (MIT, Copyright (c) 2024 Digital Samba). Changed: a repeated phrase is an error instead of the first match.
 */
export type SpokenWord = { text: string; start: number; end: number }

/** Lower case, without punctuation or accents' composition differences; any script. */
export const plainWords = (text: string): string[] =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .split(/[\s\u2013\u2014-]+/)
    .map((w) => w.replace(/[^\p{L}\p{N}\p{M}]/gu, ''))
    .filter(Boolean)

export type Found = { ok: true; seconds: number } | { ok: false; problem: string }

/** Seconds of a moment in the voice. A missing or unclear phrase is a problem, never a guess. */
export function findMoment(at: At, words: readonly SpokenWord[]): Found {
  if (typeof at === 'number') return { ok: true, seconds: at }
  const quoted = `"${at.phrase}"`
  if (words.length === 0)
    return { ok: false, problem: `${quoted} needs a voice with word times; use seconds instead.` }
  const wanted = plainWords(at.phrase)
  if (wanted.length === 0) return { ok: false, problem: `${quoted} has no words.` }
  const said = words.flatMap((w) => plainWords(w.text).map((text) => ({ ...w, text })))
  const hits = said.flatMap((_, i) => (wanted.every((w, j) => said[i + j]?.text === w) ? [i] : []))
  if (hits.length === 0) return { ok: false, problem: `The voice never says ${quoted}.` }
  if (hits.length > 1 && at.nth === undefined)
    return {
      ok: false,
      problem: `The voice says ${quoted} ${hits.length} times (${hits.map((i) => `${said[i]?.start.toFixed(1)} s`).join(', ')}). Say which one with nth.`,
    }
  const hit = hits[(at.nth ?? 1) - 1]
  if (hit === undefined)
    return { ok: false, problem: `The voice says ${quoted} only ${hits.length} times.` }
  const word = at.edge === 'end' ? said[hit + wanted.length - 1] : said[hit]
  const base = at.edge === 'end' ? word?.end : word?.start
  return { ok: true, seconds: Math.max(0, (base ?? 0) + at.offset) }
}
