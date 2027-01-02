import { describe, it } from 'vitest'
import { modelFor } from '../../claude/models'
import { CHORES, CREATIVE } from './sort-samples'
import { createSorter } from './sort-message'

/** `MW_REAL_CLAUDE=/path/to/claude pnpm vitest run sort-message.real`: about 50 very small Haiku calls. */
const path = process.env['MW_REAL_CLAUDE']
const model = modelFor('balanced', 'sort')

describe.skipIf(!path || !model)('the sorter with the real claude', () => {
  it('finds most chores and hardly ever takes creative work', { timeout: 120_000 }, async (t) => {
    if (!model) return
    const isChore = createSorter({ claudePath: async () => path, env: () => process.env, model })
    const signal = new AbortController().signal
    const wrong: string[] = []
    const all = [
      ...CHORES.map((text) => ({ text, chore: true })),
      ...CREATIVE.map((text) => ({ text, chore: false })),
    ]
    const next = async (): Promise<void> => {
      for (let m = all.pop(); m; m = all.pop())
        if ((await isChore(m.text, signal)) !== m.chore) wrong.push(m.text)
    }
    await Promise.all([next(), next(), next(), next()])
    console.log('wrong:', wrong)
    t.expect(wrong.filter((w) => CREATIVE.includes(w)).length).toBeLessThanOrEqual(1)
    t.expect(wrong.length).toBeLessThanOrEqual(4)
  })
})
