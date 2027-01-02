import { useRef, type ReactNode } from 'react'
import { Stack } from '@astryxdesign/core/Stack'
import type { OutputRef } from '@shared/outputs'
import { useQuality } from '../../lib/quality/use-quality'
import { QualityList } from './QualityList'

type Props = {
  outputRef: OutputRef
  versionId: string
  /** The player; the ref lets a time in the list move it. */
  children: (player: React.RefObject<HTMLVideoElement | null>) => ReactNode
}

/** A video player with its quality result under it. */
export function VideoWithQuality({ outputRef, versionId, children }: Props): ReactNode {
  const player = useRef<HTMLVideoElement>(null)
  const quality = useQuality(outputRef, versionId)
  const jump = (seconds: number): void => {
    const video = player.current
    if (!video) return
    video.pause()
    video.currentTime = seconds
    video.scrollIntoView({ block: 'nearest' })
  }
  return (
    <Stack gap={3}>
      {children(player)}
      {quality !== undefined && <QualityList quality={quality} onJump={jump} />}
    </Stack>
  )
}
