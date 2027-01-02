/** The reason on a job's signal when the user stopped it. A quit aborts without it and goes on next time. */
export class StoppedByUser extends Error {
  override name = 'AbortError'
  constructor() {
    super('The user stopped this.')
  }
}

export const wasStopped = (signal: AbortSignal): boolean => signal.reason instanceof StoppedByUser
