import { describe, expect, it } from 'vitest'
import { PIECE_SECONDS, pieceTimeoutMs, transcribeLong } from './long-transcribe'
import type { Transcriber } from './ports'
import type { SplitAudio } from './split-audio'

const pieces =
  (n: number): SplitAudio =>
  async () =>
    Array.from({ length: n }, (_, i) => ({ file: `p${i}.wav`, start: i * PIECE_SECONDS }))
const hears: Transcriber = {
  transcribe: async (file) => [{ text: file, start: 1, end: 1.5 }],
}

describe('transcribeLong', () => {
  it('uses one call for a short recording', async () => {
    const calls: string[] = []
    const t: Transcriber = { transcribe: async (f) => (calls.push(f), []) }
    await transcribeLong({ transcriber: t, file: 'a.wav', seconds: 60, dir: '.', split: pieces(2) })
    expect(calls).toEqual(['a.wav'])
  })
  it('shifts each piece by its start and reports the parts', async () => {
    const parts: string[] = []
    const words = await transcribeLong({
      transcriber: hears,
      file: 'a.wav',
      seconds: 300,
      dir: '.',
      split: pieces(5),
      onPart: (n, t) => parts.push(`${n}/${t}`),
    })
    expect(words.map((w) => w.start)).toEqual([1, 61, 121, 181, 241])
    expect(parts).toEqual(['1/5', '2/5', '3/5', '4/5', '5/5'])
  })
  it('names the part that failed', async () => {
    const t: Transcriber = {
      transcribe: async (f) => {
        if (f === 'p2.wav') throw new Error('The transcriber took too long.')
        return []
      },
    }
    await expect(
      transcribeLong({ transcriber: t, file: 'a', seconds: 300, dir: '.', split: pieces(5) }),
    ).rejects.toThrow('Part 3 of 5')
  })
  it('stops between pieces when cancelled', async () => {
    const c = new AbortController()
    const t: Transcriber = { transcribe: async () => (c.abort(), []) }
    await expect(
      transcribeLong({
        transcriber: t,
        file: 'a',
        seconds: 300,
        dir: '.',
        split: pieces(5),
        signal: c.signal,
      }),
    ).rejects.toThrow('Cancelled')
  })
  it('scales the timeout between 60 and 300 s', () => {
    expect([pieceTimeoutMs(10), pieceTimeoutMs(60), pieceTimeoutMs(900)]).toEqual([
      60000, 120000, 300000,
    ])
  })
})
