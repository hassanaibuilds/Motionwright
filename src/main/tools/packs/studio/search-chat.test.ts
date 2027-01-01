import { describe, expect, it } from 'vitest'
import { fakeCtx } from './fakes'
import { createSearchChat, searchLines } from './search-chat'

const LINES = [
  'User: make the ending calm and blue',
  'Agent: done',
  'User: the ending should show the logo',
  `User: ${'filler '.repeat(100)}teal background ${'filler '.repeat(100)}`,
]

describe('studio_search_chat', () => {
  it('puts the line with the most words first, then the newest', () => {
    expect(searchLines(LINES, 'Ending blue')).toEqual([LINES[0], LINES[2]])
    expect(searchLines(LINES, 'ending')).toEqual([LINES[2], LINES[0]])
    expect(searchLines(LINES, 'purple')).toEqual([])
  })

  it('shows only the part of a long line around the words', () => {
    const [hit = ''] = searchLines(LINES, 'teal')
    expect(hit).toContain('teal background')
    expect(hit.length).toBeLessThan(210)
  })

  it('answers from this chat and says so when there is nothing', async () => {
    const ctx = await fakeCtx()
    const asked: string[] = []
    const tool = createSearchChat({
      chatLines: async (id) => {
        asked.push(id)
        return LINES
      },
    })
    expect(await tool.run({ query: 'logo' }, ctx)).toMatchObject({
      status: 'ok',
      summary: '- User: the ending should show the logo',
    })
    expect(asked).toEqual([ctx.session.id])
    expect(await tool.run({ query: 'purple' }, ctx)).toMatchObject({
      summary: expect.stringContaining('Nothing in this chat'),
    })
  })
})
