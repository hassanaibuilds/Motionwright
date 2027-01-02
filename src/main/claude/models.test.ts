import { describe, expect, it } from 'vitest'
import { ClaudeEffort, ClaudeUse } from '@shared/claude-use'
import { directorChoice, modelArgs, modelFor } from './models'

describe('which model does what (spec 102)', () => {
  it('lets Opus direct and small models do the simple work', () => {
    expect(modelFor('balanced', 'direct')?.model).toBe('opus')
    expect(modelFor('balanced', 'review')?.model).toBe('sonnet')
    for (const job of ['chore', 'sort', 'search'] as const)
      expect(modelFor('balanced', job)?.model).toBe('haiku')
  })

  it('directs with Sonnet when the user wants to save the most', () => {
    expect(modelFor('saver', 'direct')?.model).toBe('sonnet')
  })

  it("leaves the account's model alone when asked to", () => {
    expect(modelFor('account', 'direct')).toBeUndefined()
    expect(modelFor('account', 'chore')).toBeUndefined()
    expect(modelArgs(undefined)).toEqual([])
  })

  it('directs with the effort the user chose, and only the director', () => {
    for (const effort of ClaudeEffort.options) {
      expect(modelArgs(directorChoice('balanced', effort))).toEqual([
        ...['--model', 'opus', '--effort', effort, '--fallback-model', 'sonnet'],
      ])
      expect(modelArgs(directorChoice('account', effort))).toEqual(['--effort', effort])
      expect(modelArgs(directorChoice('balanced', effort, true))).toEqual(['--effort', effort])
    }
    expect(modelFor('balanced', 'review')?.effort).toBe('medium')
  })

  it('always names another model to fall back to', () => {
    for (const use of ClaudeUse.options)
      for (const job of ['direct', 'review', 'chore', 'sort', 'search'] as const) {
        const c = modelFor(use, job)
        if (!c) continue
        expect(c.fallback).not.toBe(c.model)
        expect(modelArgs(c)).toEqual([
          ...['--model', c.model, '--effort', c.effort],
          ...['--fallback-model', c.fallback],
        ])
      }
  })
})
