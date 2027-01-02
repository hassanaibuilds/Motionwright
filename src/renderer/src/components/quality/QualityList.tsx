import type { ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Collapsible } from '@astryxdesign/core/Collapsible'
import { Stack } from '@astryxdesign/core/Stack'
import { Text } from '@astryxdesign/core/Text'
import { QUALITY_CHECKS } from '@shared/quality'
import type { Quality, QualityItem } from '@shared/quality'
import { clock, qualityGroups } from '../../lib/quality/quality-view'
import { QualityBadge } from './QualityBadge'

type Props = {
  /** `null`: never checked. */
  quality: Quality | null
  /** Moves the player to a moment, in seconds. */
  onJump: (seconds: number) => void
}

const NEVER =
  'There is no result for this version. Only final videos are checked, right after they are made.'

function Reason({ item, onJump }: { item: QualityItem; onJump: Props['onJump'] }): ReactNode {
  return (
    <li>
      <Stack gap={1}>
        <Text weight="medium">{QUALITY_CHECKS[item.check].title}</Text>
        {item.status !== 'passed' && <Text color="secondary">{item.message}</Text>}
        {item.excuse && <Text color="secondary">You wrote: “{item.excuse}”</Text>}
        {item.status !== 'passed' && item.at.length > 0 && (
          <Stack direction="horizontal" gap={1} wrap="wrap">
            {item.at.map((t, i) => (
              <Button
                key={`${String(t)}-${String(i)}`}
                label={`Go to ${clock(t)}`}
                size="sm"
                variant="secondary"
                onClick={() => onJump(t)}
              >
                {clock(t)}
              </Button>
            ))}
          </Stack>
        )}
      </Stack>
    </li>
  )
}

/** The badge and, when opened, every reason in plain words, grouped (spec 069). */
export function QualityList({ quality, onJump }: Props): ReactNode {
  const trigger = (
    <Stack direction="horizontal" gap={2} vAlign="center">
      <Text weight="medium">Quality</Text>
      <QualityBadge result={quality?.result ?? 'not-checked'} />
    </Stack>
  )
  return (
    <Collapsible
      key={quality?.checkedAt ?? 'none'}
      trigger={trigger}
      defaultIsOpen={quality?.result === 'not-passed'}
    >
      {quality ? (
        <Stack gap={3}>
          {qualityGroups(quality).map((g) => (
            <section key={g.id} aria-label={g.title}>
              <Stack gap={1}>
                <Text type="label" weight="semibold">
                  {g.title} ({g.items.length})
                </Text>
                <ul style={{ margin: 0, padding: 0, listStyle: 'none' }}>
                  {g.items.map((i) => (
                    <Reason key={i.check} item={i} onJump={onJump} />
                  ))}
                </ul>
              </Stack>
            </section>
          ))}
        </Stack>
      ) : (
        <Text color="secondary">{NEVER}</Text>
      )}
    </Collapsible>
  )
}
