import type { Transcriber } from './ports'
import type { Word } from './schemas'
import type { SplitAudio } from './split-audio'
import { shiftWords } from './stitch'

/** Recordings up to this long go to the transcriber in one call; longer ones in pieces. */
export const SINGLE_CALL_SECONDS = 90
export const PIECE_SECONDS = 60

/** Time allowed for one piece: scaled to its length, 60 to 300 s (the same rule as a voiceover chunk). */
export const pieceTimeoutMs = (seconds: number): number =>
  Math.min(300, Math.max(60, Math.round(seconds * 2))) * 1000

/**
 * Word times for a recording of any length. A short one is one call; a long one is cut into 60 s pieces, each
 * transcribed with its own timeout and shifted by its start, so a slow machine never loses the whole recording
 * and a cancel stops between pieces. Without a splitter it falls back to one call with a timeout scaled to the length.
 */
export async function transcribeLong(o: {
  transcriber: Transcriber
  file: string
  seconds: number
  dir: string
  split: SplitAudio | undefined
  signal?: AbortSignal | undefined
  onPart?: ((n: number, total: number) => void) | undefined
}): Promise<Word[]> {
  const single = (): Promise<Word[]> =>
    o.transcriber.transcribe(o.file, { signal: o.signal, timeoutMs: pieceTimeoutMs(o.seconds) })
  if (o.seconds <= SINGLE_CALL_SECONDS || !o.split) return single()
  const pieces = await o.split(o.file, o.dir, PIECE_SECONDS)
  const words: Word[] = []
  for (const [i, piece] of pieces.entries()) {
    if (o.signal?.aborted) throw new Error('Cancelled.')
    o.onPart?.(i + 1, pieces.length)
    const left = Math.min(PIECE_SECONDS, o.seconds - piece.start)
    try {
      const heard = await o.transcriber.transcribe(piece.file, {
        signal: o.signal,
        timeoutMs: pieceTimeoutMs(left),
      })
      words.push(...shiftWords(heard, piece.start))
    } catch (cause) {
      const why = cause instanceof Error ? cause.message : String(cause)
      throw new Error(
        `Part ${String(i + 1)} of ${String(pieces.length)} of the recording: ${why}`,
        { cause },
      )
    }
  }
  return words
}
