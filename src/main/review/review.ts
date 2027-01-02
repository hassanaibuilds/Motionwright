import { QUALITY_CHECKS } from '@shared/quality'
import type { Quality } from '@shared/quality'
import { mustFix } from '@shared/review'
import type { Review } from '@shared/review'
import type { Film } from '../quality/film'
import type { CreativeHost } from '../verify/host'
import { briefOf } from './brief'
import { MAX_FRAMES, showFilm } from './frames'
import type { ReviewDeps } from './port'
import { REVIEWER } from './prompt'
import { converse } from './talk'
import type { Outcome } from './talk'

type Before = { film: Film; review: Review }

/** One review of one film by the second agent. It never throws for a failed review, only for a cancel. */
export async function reviewFilm(
  d: ReviewDeps & { host: CreativeHost; ffmpeg: string; signal: AbortSignal; flip: () => boolean },
  o: { sessionDir: string; film: Film; quality: Quality; before?: Before },
): Promise<Review> {
  const { host, signal } = d
  const max = o.before ? MAX_FRAMES / 2 : MAX_FRAMES
  const show = (f: Film) =>
    showFilm(host, {
      ...{ ffmpeg: d.ffmpeg, video: f.video, times: f.times, max, signal },
      seconds: f.version.seconds ?? f.times?.seconds ?? 10,
      width: f.version.width ?? 1920,
      height: f.version.height ?? 1080,
    })
  const mine = await show(o.film)
  const other = o.before ? await show(o.before.film) : undefined
  const earlier = mustFix(o.before?.review).map((p, i) => ({ n: i + 1, what: p.what, at: p.at }))
  const brief = await briefOf({
    ...{ sessionDir: o.sessionDir, quality: o.quality, unseen: mine.unseen },
    userTexts: await d.userTexts(o.film.output.sessionId),
    page: o.film.pages[0]?.dir,
  })
  const generic = o.quality.items.flatMap((i) =>
    QUALITY_CHECKS[i.check].level === 'generic' && (i.status === 'failed' || i.status === 'look')
      ? [i.check]
      : [],
  )
  const once = async (): Promise<Outcome> => {
    const talk = await d.reviewer.open(REVIEWER, signal)
    try {
      return await converse(talk, {
        ...{ film: mine.parts, brief, generic, newFirst: d.flip() },
        ...(other ? { before: { film: other.parts, earlier } } : {}),
      })
    } finally {
      talk.close()
      signal.throwIfAborted()
    }
  }
  const first = await once()
  const r = !first.ok && first.again ? await once() : first
  if (!r.ok) return r.review
  return {
    ...{ status: 'reviewed', reviewedAt: host.now().toISOString(), about: r.about },
    ...{ answer: r.answer, tokens: r.tokens },
    // An earlier problem the reviewer did not mention is not called fixed.
    earlier: earlier.map((e) => ({
      what: e.what,
      state: r.answer.earlier.find((x) => x.n === e.n)?.state ?? 'unknown',
    })),
    ...(o.before && r.better
      ? { compared: { versionId: o.before.film.version.id, better: r.better } }
      : {}),
  }
}
