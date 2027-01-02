import type { QualityItem } from '@shared/quality'
import { item } from '../item'
import { onTarget } from './loudness'
import type { Loudness } from './loudness'

/** What the sound track says, as result lines. */
export function soundItems(
  l: Loudness | undefined,
  wantsSound: boolean,
  final = true,
): QualityItem[] {
  const silent = !l || l.silent
  if (silent)
    return [
      wantsSound
        ? item('sound', 'failed', 'The film should have sound, but it is silent.', {
            fix: 'Give the voiceover or music to video_write (or to video_join), then render again.',
          })
        : item('sound', 'passed', 'No sound was planned and there is none.'),
      item('loudness', 'passed', 'No sound to level.'),
    ]
  const level = `${l.lufs.toFixed(1)} LUFS, peak ${l.peak.toFixed(1)} dB`
  return [
    item('sound', 'passed', 'The film has sound.'),
    onTarget(l) || !final
      ? item('loudness', 'passed', final ? level : `${level}; the final render sets it right.`)
      : item('loudness', 'look', `Not at the usual level of −14 LUFS: ${level}.`),
  ]
}
