import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CreativeHost } from '../../../verify/host'
import { runWatched, STUCK, STUCK_MS } from './stuck'

beforeEach(() => void vi.useFakeTimers())
afterEach(() => void vi.useRealTimers())

const CMD = { file: 'x', args: [] }
let say: (line: string) => void = () => undefined
const host: CreativeHost = {
  now: () => new Date(),
  run: (_c, o) =>
    new Promise((_, reject) => {
      say = (l) => o.onLine?.(l)
      o.signal.addEventListener('abort', () => reject(new Error('Cancelled')))
    }),
}

describe('a stuck render', () => {
  it('is stopped after 3 minutes without a new line', async () => {
    const run = runWatched(host, CMD, { signal: new AbortController().signal, onLine: () => {} })
    const failed = expect(run).rejects.toThrow(STUCK)
    await vi.advanceTimersByTimeAsync(STUCK_MS - 1000)
    say('50%')
    await vi.advanceTimersByTimeAsync(STUCK_MS - 1000)
    say('50%')
    await vi.advanceTimersByTimeAsync(1000)
    await failed
  })
  it('keeps a cancel a cancel', async () => {
    const stop = new AbortController()
    const run = runWatched(host, CMD, { signal: stop.signal, onLine: () => {} })
    const failed = expect(run).rejects.toThrow('Cancelled')
    stop.abort()
    await failed
    expect(vi.getTimerCount()).toBe(0)
  })
})
