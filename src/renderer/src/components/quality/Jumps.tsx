import type { ReactNode } from 'react'
import { Button } from '@astryxdesign/core/Button'
import { Stack } from '@astryxdesign/core/Stack'
import { clock } from '../../lib/quality/quality-view'

/** Buttons that move the player to these moments. */
export function Jumps({
  at,
  onJump,
}: {
  at: readonly number[]
  onJump: (seconds: number) => void
}): ReactNode {
  if (at.length === 0) return null
  return (
    <Stack direction="horizontal" gap={1} wrap="wrap">
      {at.map((t, i) => (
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
  )
}
