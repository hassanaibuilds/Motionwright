import { useCallback } from 'react'
import type { IpcEvent } from '@shared/ipc/contract'
import type { OutputRef } from '@shared/outputs'
import type { Quality } from '@shared/quality'
import { invoke } from '../ipc'
import { useLiveLoad } from '../use-live-load'

const EVENTS: readonly IpcEvent[] = ['outputs:changed']

/** The saved quality result of one version, kept current; `null` when it was never checked. */
export function useQuality({ sessionId, outputId }: OutputRef, versionId: string) {
  const load = useCallback(
    (): Promise<Quality | null> => invoke('outputs:quality', { sessionId, outputId, versionId }),
    [sessionId, outputId, versionId],
  )
  return useLiveLoad<Quality | null | undefined>(load, undefined, EVENTS).data
}
