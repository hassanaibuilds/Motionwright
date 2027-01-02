import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ChatBlockView } from '../ChatBlockView'
import { changesTitle } from './ChangesCard'

const block = {
  type: 'changes' as const,
  id: 'c',
  pointId: 't1',
  source: 'turn' as const,
  total: 3,
  files: [
    { path: 'script.md', change: 'added' as const },
    { path: 'video/a/index.html', change: 'changed' as const },
  ],
}

describe('changes block (spec 066)', () => {
  it('lists the changed files and how many are not shown', () => {
    const html = renderToStaticMarkup(
      <ChatBlockView block={block} isLast onSend={() => {}} onRetry={() => {}} />,
    )
    expect(html).toContain('Changed 3 files')
    expect(html).toContain('New · script.md')
    expect(html).toContain('Changed · video/a/index.html')
    expect(html).toContain('and 1 more')
  })
  it('names one file and a "Go back" in plain words', () => {
    expect(changesTitle({ source: 'turn', total: 1 })).toBe('Changed 1 file')
    expect(changesTitle({ source: 'go-back', total: 2 })).toBe('Put back 2 files')
  })
  it('offers "Go back" under a turn and "Undo" under a "Go back"', () => {
    const view = (source: 'turn' | 'go-back', isRunning: boolean) =>
      renderToStaticMarkup(
        <ChatBlockView
          block={{ ...block, source }}
          isLast
          isRunning={isRunning}
          onSend={() => {}}
          onRetry={() => {}}
          onGoBack={() => {}}
        />,
      )
    expect(view('turn', false)).toContain('Go back')
    expect(view('turn', true)).toContain('disabled')
    expect(view('go-back', false)).toContain('Undo')
  })
})
