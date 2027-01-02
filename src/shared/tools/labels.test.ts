import { describe, expect, it } from 'vitest'
import { calledTool, toolDetail, toolLabel } from './labels'

const packLabels = {
  video_render_draft: 'Rendering a draft',
  research_search_web: 'Searching the web',
}

describe('spec 048 tool labels', () => {
  it('AC-34 strips the MCP prefix and uses the pack label', () => {
    expect(toolLabel('mcp__motionwright__video_render_draft', {}, packLabels)).toBe(
      'Rendering a draft',
    )
    expect(toolLabel('video_render_draft', undefined, packLabels)).toBe('Rendering a draft')
  })

  it('AC-34 labels the discovery tools and a tools_run call as the tool it runs', () => {
    expect(toolLabel('tools_find')).toBe('Finding tools')
    expect(toolLabel('mcp__motionwright__tools_load')).toBe('Loading tools')
    expect(toolLabel('tools_run', { name: 'video_render_draft', input: {} }, packLabels)).toBe(
      'Rendering a draft',
    )
    expect(toolLabel('tools_run', { nope: 1 })).toBe('Running a tool')
  })

  it('AC-34 an unknown tool becomes plain words', () => {
    expect(toolLabel('image_design_export')).toBe('Image design export')
  })

  it('AC-34 detail is one short line: query, address or file count; tools_run reads the inner input', () => {
    expect(toolDetail('research_search_web', { query: 'kine app' })).toBe('kine app')
    expect(toolDetail('research_fetch_page', { url: 'https://a.b/c' })).toBe('https://a.b/c')
    expect(toolDetail('video_write_files', { files: [{}, {}] })).toBe('2 files')
    expect(toolDetail('tools_find', { query: 'q'.repeat(300) })?.length).toBe(160)
    expect(toolDetail('tools_run', { name: 'research_search_web', input: { query: 'x y' } })).toBe(
      'x y',
    )
    expect(toolDetail('tools_load', { names: ['a_b', 'c_d'] })).toBe('a_b, c_d')
    expect(toolDetail('video_create', { text: 'secret script' })).toBeUndefined()
  })
})

describe('file tools (spec 066)', () => {
  it('labels them plainly and shows the path inside the project folder only', () => {
    expect(toolLabel('Edit')).toBe('Editing a file')
    const home = '/Users/me/data/sessions/1/work/video/launch/index.html'
    expect(toolDetail('Edit', { file_path: home, new_string: 'x' })).toBe('video/launch/index.html')
    expect(toolDetail('Read', { file_path: '/Users/me/secret/a.txt' })).toBe('a.txt')
    expect(toolDetail('Read', { file_path: 'DIRECTION.md' })).toBe('DIRECTION.md')
    expect(toolDetail('Grep', { pattern: 'headline' })).toBe('headline')
  })
})

describe('locked terminal (spec 067)', () => {
  it('shows the first line of the command', () => {
    expect(toolDetail('mcp__motionwright__terminal_run', { command: '\nnode check.js\nls' })).toBe(
      'node check.js',
    )
    expect(toolDetail('terminal_run', {})).toBeUndefined()
  })
})

it('names the tool behind tools_run, so a page read that way counts as outside content', () => {
  const input = { name: 'research_open_page', input: { url: 'https://a.b' } }
  expect(calledTool('mcp__motionwright__tools_run', input)).toBe('research_open_page')
  expect(calledTool('Read', {})).toBe('Read')
})
