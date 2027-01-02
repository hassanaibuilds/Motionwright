import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { Quality } from '@shared/quality'
import { clock, qualityGroups } from '../../lib/quality/quality-view'
import { QualityList } from './QualityList'

const quality: Quality = {
  versionId: 'v2',
  result: 'not-passed',
  checkedAt: '2027-01-02T10:00:00.000Z',
  items: [
    { check: 'page', status: 'passed', message: 'Fine.', at: [] },
    { check: 'fonts', status: 'failed', message: 'A font is missing.', at: [75.4] },
    { check: 'safe', status: 'look', message: 'Text near the edge.', at: [] },
    { check: 'sound', status: 'not-measured', message: 'The check took too long.', at: [] },
    { check: 'slide-deck', status: 'failed', message: 'Deck.', at: [], excuse: 'like my slides' },
    { check: 'craft', status: 'look', message: 'A hint for the agent.', at: [] },
  ],
}

describe('quality list', () => {
  it('groups the reasons, problems first, and always names what was not checked', () => {
    expect(qualityGroups(quality).map((g) => g.title)).toEqual([
      'Problems',
      'Needs a look',
      'Not checked',
      'You asked for it',
      'Passed',
    ])
  })
  it('says the result in words, with times as labelled buttons', () => {
    const html = renderToStaticMarkup(<QualityList quality={quality} onJump={() => {}} />)
    expect(html).toContain('Not passed')
    expect(html).toContain('A font is missing.')
    expect(html).toContain('The check took too long.')
    expect(html).toContain('Go to 1:15')
    expect(html).not.toContain('A hint for the agent.')
  })
  it('says plainly that a version was never checked', () => {
    const html = renderToStaticMarkup(<QualityList quality={null} onJump={() => {}} />)
    expect(html).toContain('Not checked')
  })
  it('writes times like a player', () => {
    expect([0, 9.9, 317].map(clock)).toEqual(['0:00', '0:09', '5:17'])
  })
})
