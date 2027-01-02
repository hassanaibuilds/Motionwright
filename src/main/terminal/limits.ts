/** What one command may use (spec 067). */
export type Limits = {
  memoryBytes: number
  processes: number
  fileBytes: number
  /** Stop when the disk has less than this left. */
  freeDiskBytes: number
  outputBytes: number
  /** How often the limits are checked. */
  checkEveryMs: number
}

const GB = 1024 ** 3

export const DEFAULT_LIMITS: Limits = {
  memoryBytes: 4 * GB,
  processes: 64,
  fileBytes: 4 * GB,
  freeDiskBytes: 2 * GB,
  outputBytes: 20 * 1024 ** 2,
  checkEveryMs: 350,
}

export const DEFAULT_SECONDS = 60
export const MAX_SECONDS = 300

/** Why a command was stopped before it ended by itself. `lost` = we cannot be sure it all ended. */
export type StopReason = 'time' | 'memory' | 'processes' | 'disk' | 'output' | 'cancelled' | 'lost'
