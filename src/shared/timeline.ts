import { z } from 'zod'
import { OutputHandle } from './tools/manifest'

/** `TIMELINE.json` in a video's work folder (spec 068): one file that picture, sound, captions and checks read. */
export const TIMELINE_FILE = 'TIMELINE.json'
/** The worked-out times, written by the app next to each `index.html`. */
export const TIMES_FILE = 'timeline.js'

const Id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Lower-case words joined by hyphens.')
const Offset = z.number().min(-10).max(10).default(0)

/** A moment in film time: seconds, or a phrase of the voice. */
export const At = z.union([
  z.number().min(0),
  z.strictObject({
    phrase: z.string().trim().min(1).max(200),
    /** Which one, when the voice says it more than once (1 = the first). */
    nth: z.number().int().min(1).optional(),
    edge: z.enum(['start', 'end']).default('start'),
    offset: Offset,
  }),
])
export type At = z.infer<typeof At>

export const EventKind = z.enum(['reveal', 'action', 'transition', 'sound', 'pause'])
export type EventKind = z.infer<typeof EventKind>

export const Timeline = z.strictObject({
  /** Length of the film; left out = the length of the voice. */
  seconds: z.number().positive().max(3600).optional(),
  /** The voiceover the phrases are taken from; left out = the audio given to video_write. */
  voice: OutputHandle.optional(),
  scenes: z
    .array(
      z.strictObject({
        id: Id,
        start: At,
        /** Left out = until the next scene, or the end of the film. */
        end: At.optional(),
        purpose: z.string().max(300).default(''),
      }),
    )
    .min(1)
    .max(300),
  events: z
    .array(
      z.strictObject({
        id: Id,
        scene: Id,
        kind: EventKind,
        at: At,
        /** End of a move or of a planned pause. */
        until: At.optional(),
        /** For a pause: why it is there. */
        note: z.string().max(300).default(''),
      }),
    )
    .max(1000)
    .default([]),
  /** Long videos made in parts: which stretch of the film each segment shows. */
  parts: z
    .array(z.strictObject({ segment: z.number().int().min(1).max(99), start: At, end: At }))
    .max(99)
    .default([]),
})
export type Timeline = z.infer<typeof Timeline>

/** The same timeline with every moment as seconds. */
export type Times = {
  seconds: number
  /** Word times were only estimated from the sentences. */
  estimated: boolean
  scenes: { id: string; start: number; end: number }[]
  events: { id: string; scene: string; kind: EventKind; at: number; until?: number }[]
  parts: { segment: number; start: number; end: number }[]
}
