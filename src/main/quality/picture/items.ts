import type { QualityItem } from '@shared/quality'
import type { Times } from '@shared/timeline'
import { clockList, item } from '../item'
import type { Picture, Stretch } from './analyse'

/** Blank for longer than this is a fault; shorter blanks are common between scenes (calibration). */
const BLANK_FAIL = 1
const STILL_LOOK = 3
const STILL_BAD = 6
const EDGE = 0.5

const long = (s: Stretch): number => s.to - s.from
/** Planned pauses are not a fault: a stretch that one covers for the most part is left out. */
const planned = (s: Stretch, times: Times | undefined): boolean =>
  times?.events.some(
    (e) =>
      e.kind === 'pause' &&
      Math.min(s.to, e.until ?? e.at) - Math.max(s.from, e.at) >
        Math.max(long(s) / 2, long(s) - STILL_LOOK),
  ) ?? false

/** What the finished picture says, as result lines. */
export function pictureItems(p: Picture, times: Times | undefined): QualityItem[] {
  const blanks = p.blank.filter((b) => b.to > EDGE && b.from < p.seconds - EDGE)
  const bad = blanks.filter((b) => long(b) >= BLANK_FAIL && !planned(b, times))
  const brief = blanks.filter((b) => long(b) < 2.5 / 30)
  const still = p.still.filter((s) => !planned(s, times))
  const longest = still[0] ? long(still[0]) : 0
  const stillAt = still.filter((s) => long(s) > STILL_LOOK).map((s) => s.from)
  return [
    bad.length || p.glitches.length
      ? item(
          'blank',
          'failed',
          [
            ...(bad.length ? [`The frame is empty at ${clockList(bad.map((b) => b.from))}.`] : []),
            ...(p.glitches.length ? [`A single wrong frame at ${clockList(p.glitches)}.`] : []),
          ].join(' '),
          {
            at: [...bad.map((b) => b.from), ...p.glitches],
            fix: 'Close the gap between scenes, or plan it as a pause in TIMELINE.json.',
          },
        )
      : brief.length
        ? item(
            'blank',
            'look',
            `An empty frame flashes by at ${clockList(brief.map((b) => b.from))}.`,
            {
              at: brief.map((b) => b.from),
            },
          )
        : item('blank', 'passed', 'No blank or stray frames.'),
    p.flashes.length
      ? item(
          'flashes',
          'failed',
          `More than 3 flashes in a second at ${clockList(p.flashes)}. This can harm viewers.`,
          {
            at: p.flashes,
            fix: 'Flash at most 3 times in any second, or make the change smaller or softer.',
          },
        )
      : item('flashes', 'passed', 'No harmful flashing.'),
    longest > STILL_LOOK
      ? item(
          'stillness',
          longest > STILL_BAD ? 'failed' : 'look',
          `Nothing moves for ${longest.toFixed(1)} s, from ${clockList(stillAt)}.`,
          {
            at: stillAt,
            fix: 'Let something happen, or plan the pause in TIMELINE.json with a reason.',
          },
        )
      : item('stillness', 'passed', `The longest still stretch is ${longest.toFixed(1)} s.`),
    item(
      'still-time',
      'passed',
      `${String(Math.round(p.stillShare * 100))}% of the film stands still.`,
    ),
  ]
}

/** True when the film opens on an empty frame (also a poor thumbnail). */
export const opensEmpty = (p: Picture): boolean => p.blank.some((b) => b.from === 0)
