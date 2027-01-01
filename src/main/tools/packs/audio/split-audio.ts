import { execFile } from 'node:child_process'
import { readdir } from 'node:fs/promises'
import { join } from 'node:path'

/** One piece of a long recording and where it starts in the whole (seconds). */
export type AudioPiece = { file: string; start: number }
export type SplitAudio = (file: string, dir: string, pieceSeconds: number) => Promise<AudioPiece[]>

/** ffmpeg arguments: 16 kHz mono WAV pieces (what Whisper reads), cut sample-exact every `pieceSeconds`. */
export const splitArgs = (input: string, dir: string, pieceSeconds: number): string[] => [
  '-hide_banner',
  '-loglevel',
  'error',
  '-y',
  '-i',
  input,
  '-vn',
  '-ac',
  '1',
  '-ar',
  '16000',
  '-c:a',
  'pcm_s16le',
  '-f',
  'segment',
  '-segment_time',
  String(pieceSeconds),
  '-reset_timestamps',
  '1',
  join(dir, 'piece-%04d.wav'),
]

/** Splits with a separate ffmpeg process (ADR 0015); `signal` kills it when the job is cancelled. */
export const ffmpegSplitter =
  (ffmpeg: string, signal?: AbortSignal): SplitAudio =>
  async (file, dir, pieceSeconds) => {
    await new Promise<void>((resolve, reject) => {
      execFile(
        ffmpeg,
        splitArgs(file, dir, pieceSeconds),
        { windowsHide: true, ...(signal ? { signal } : {}) },
        (error, _out, stderr) =>
          error
            ? reject(
                new Error(
                  `ffmpeg could not split the recording: ${stderr.trim().split('\n').at(-1) ?? error.message}`,
                ),
              )
            : resolve(),
      )
    })
    const names = (await readdir(dir)).filter((n) => /^piece-\d{4}\.wav$/.test(n)).sort()
    return names.map((n, i) => ({ file: join(dir, n), start: i * pieceSeconds }))
  }
