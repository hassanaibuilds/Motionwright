import type { ReactNode } from 'react'
import { Stack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import type { Review, Reviewed } from '@shared/review'
import { EARLIER_LABELS, LEVEL_LABELS, scoreLine, tokenLine } from '../../lib/quality/review-view'
import { Jumps } from './Jumps'

type Props = { review: Review; onJump: (seconds: number) => void }

const at = (t: number | null): number[] => (t === null ? [] : [t])

function Result({ review, onJump }: { review: Reviewed; onJump: Props['onJump'] }): ReactNode {
  const { answer } = review
  return (
    <>
      <Text>It saw: {review.about}</Text>
      {answer.missed.length > 0 && (
        <Text>Missing from what you asked: {answer.missed.join('; ')}</Text>
      )}
      <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
        {review.earlier.map((e, i) => (
          <li key={`earlier-${String(i)}`}>
            <Text color="secondary">
              {EARLIER_LABELS[e.state]}: {e.what}
            </Text>
          </li>
        ))}
        {answer.problems.map((p, i) => (
          <li key={`problem-${String(i)}`}>
            <Stack gap={1}>
              <Text weight="medium">
                {LEVEL_LABELS[p.level]}: {p.what}
              </Text>
              <Text color="secondary">{p.why}</Text>
              <Jumps at={at(p.at)} onJump={onJump} />
            </Stack>
          </li>
        ))}
      </ul>
      <Text>Weakest shot: {answer.weakest.why}</Text>
      <Jumps at={at(answer.weakest.at)} onJump={onJump} />
      <Text type="supporting" color="secondary">
        {scoreLine(answer.scores)}
      </Text>
      <Text type="supporting" color="secondary">
        It saw frames, not movement, and heard no sound. {tokenLine(review.tokens)}
      </Text>
    </>
  )
}

/** What the second agent says about the film (spec 070). */
export function ReviewPart({ review, onJump }: Props): ReactNode {
  return (
    <section aria-label="Review">
      <Stack gap={1}>
        <Text type="label" weight="semibold">
          Review by a second agent
        </Text>
        {review.status === 'reviewed' && <Result review={review} onJump={onJump} />}
        {review.status === 'waiting' && (
          <Text color="secondary">
            {review.for === 'limit'
              ? 'Waiting: your Claude usage limit is reached. The review runs by itself when it resets and the app is open.'
              : 'Not finished yet.'}
          </Text>
        )}
        {review.status === 'none' && <Text color="secondary">Not reviewed. {review.why}</Text>}
      </Stack>
    </section>
  )
}
