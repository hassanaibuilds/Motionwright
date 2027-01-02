import { describe, expect, it } from 'vitest'
import { QualityItem, resultOf } from './quality'
import type { CheckStatus, QualityCheckId } from './quality'

const line = (check: QualityCheckId, status: CheckStatus, excuse?: string): QualityItem =>
  QualityItem.parse({ check, status, message: 'x', ...(excuse ? { excuse } : {}) })

describe('the result of a video (spec 069)', () => {
  it('passes only when every check passed', () => {
    expect(resultOf([line('fonts', 'passed'), line('stillness', 'passed')])).toBe('passed')
    expect(resultOf([])).toBe('not-checked')
  })
  it('never counts a check that did not run as passed', () => {
    expect(resultOf([line('fonts', 'not-measured')])).toBe('look')
    expect(resultOf([line('other-frames', 'not-measured')])).toBe('passed')
  })
  it('excuses a generic failure, never a broken one', () => {
    expect(resultOf([line('headline-place', 'failed')])).toBe('not-passed')
    expect(resultOf([line('headline-place', 'failed', 'I want it there')])).toBe('passed')
    expect(resultOf([line('fonts', 'failed', 'I want it there')])).toBe('not-passed')
  })
  it('needs a look when something is unsure', () => {
    expect(resultOf([line('fonts', 'passed'), line('facts', 'look')])).toBe('look')
  })
})
