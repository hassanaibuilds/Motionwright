import type { CheckStatus, QualityCheckId, QualityItem } from '@shared/quality'

/** One result line; seconds are rounded and capped so a long list stays readable. */
export const item = (
  check: QualityCheckId,
  status: CheckStatus,
  message: string,
  more: { fix?: string; at?: readonly number[] } = {},
): QualityItem => ({
  check,
  status,
  message: message.slice(0, 400),
  ...(more.fix ? { fix: more.fix.slice(0, 400) } : {}),
  at: [...new Set((more.at ?? []).map((t) => Math.max(0, Math.round(t * 10) / 10)))].slice(0, 20),
})

export const list = (things: readonly string[], max = 4): string =>
  things.slice(0, max).join('; ') +
  (things.length > max ? `; and ${String(things.length - max)} more` : '')

export const clockList = (at: readonly number[]): string =>
  at
    .slice(0, 5)
    .map((s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`)
    .join(', ')
