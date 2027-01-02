import type { Pauser } from '../turn/pauser'

/** Pause, continue and stop for the tools. The pauser needs the turn runner, built after them: it arrives late. */
export function createLateControl() {
  const ref: { current?: Pauser } = {}
  const act = (name: 'pause' | 'continue' | 'stop') => async (sessionId: string) => {
    if (!ref.current) throw new Error('The app is still starting.')
    await ref.current[name](sessionId)
  }
  return {
    control: { pause: act('pause'), continue: act('continue'), stop: act('stop') },
    bind: (pauser: Pauser) => void (ref.current = pauser),
  }
}
