import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Quality } from '@shared/quality'
import type { JobSpec } from '../tools/types'
import { videoExcuseTool, videoReportProblemTool } from '../tools/packs/video/quality-tools'
import { fakeToolContext } from '../verify/testing/fake-context'
import type { FakeToolContext } from '../verify/testing/fake-context'
import { fakeOutputs } from '../verify/testing/fake-outputs'
import { copyPage } from './film'
import { checkTheUnchecked, RECHECK_KIND } from './recheck'
import { readQuality, saveQuality } from './store'

const SAID = 'Keep the headline at the top left in every scene, I like it there.'
const userTexts = async (): Promise<string[]> => [SAID]
const result = (versionId: string): Quality => ({
  versionId,
  result: 'not-passed',
  checkedAt: '2027-01-02T10:00:00.000Z',
  items: [
    { check: 'headline-place', status: 'failed', message: 'Same place.', at: [] },
    { check: 'page', status: 'passed', message: 'Fine.', at: [] },
  ],
})

let t: FakeToolContext
let outputId: string
const ref = (versionId: string) => ({ sessionId: t.session.id, outputId, versionId })
beforeEach(async () => {
  t = await fakeToolContext()
  t.outputs = fakeOutputs(await mkdtemp(join(tmpdir(), 'mw-quality-')))
  const o = await t.outputs.create({
    ...{ sessionId: t.session.id, kind: 'video', title: 'Film', files: ['/x/final.mp4'] },
    meta: { stage: 'final' },
  })
  await t.outputs.addVersion({ sessionId: t.session.id, outputId: o.id }, ['/x/final.mp4'], {
    stage: 'final',
  })
  outputId = o.id
  for (const v of ['v1', 'v2'])
    await mkdir(t.outputs.absolutePath(t.session.id, outputId, v), { recursive: true })
})

describe('an accepted finding', () => {
  const excuse = (quote: string, check = 'headline-place') => {
    const tool = videoExcuseTool(userTexts)
    return tool.run(tool.input.parse({ outputId, versionId: 'v1', check, quote }), t)
  }
  it('is refused when the user never wrote those words', async () => {
    await saveQuality(t.outputs, ref('v1'), result('v1'))
    expect(await excuse('the user is fine with this')).toMatchObject({ status: 'error' })
    expect((await readQuality(t.outputs, ref('v1')))?.result).toBe('not-passed')
  })
  it('holds for that version only', async () => {
    for (const v of ['v1', 'v2']) await saveQuality(t.outputs, ref(v), result(v))
    expect(await excuse('keep the headline at the top left')).toMatchObject({ status: 'ok' })
    expect((await readQuality(t.outputs, ref('v1')))?.result).toBe('passed')
    expect((await readQuality(t.outputs, ref('v2')))?.result).toBe('not-passed')
  })
  it('is refused for something broken', async () => {
    await saveQuality(t.outputs, ref('v1'), result('v1'))
    expect(await excuse('keep the headline at the top left', 'fonts')).toMatchObject({
      status: 'error',
    })
  })
})

describe('a restart in the middle of the gate', () => {
  it('queues the check for every final without a result, and only those', async () => {
    await saveQuality(t.outputs, ref('v1'), result('v1'))
    const queued: JobSpec[] = []
    const n = await checkTheUnchecked(t.outputs, async (s) => queued.push(s))
    expect(n).toBe(1)
    expect(queued[0]).toMatchObject({ kind: RECHECK_KIND, payload: ref('v2') })
  })
  it('checks again when the saved result cannot be read', async () => {
    await saveQuality(t.outputs, ref('v1'), result('v1'))
    await writeFile(t.outputs.absolutePath(t.session.id, outputId, 'v2/quality.json'), '{"re')
    expect(await checkTheUnchecked(t.outputs, async () => undefined)).toBe(1)
  })
})

it('judges the page as it was when the render started', async () => {
  const dir = join(t.sessionDir, 'work', 'video', 'film')
  await mkdir(dir, { recursive: true })
  await writeFile(join(dir, 'index.html'), 'as rendered')
  const copy = await copyPage(dir, undefined)
  await writeFile(join(dir, 'index.html'), 'edited later')
  expect(await readFile(join(copy, 'index.html'), 'utf8')).toBe('as rendered')
})

it('saves a reported problem in the words of the user', async () => {
  const tool = videoReportProblemTool(userTexts)
  const input = { outputId, versionId: 'v1', check: 'none', words: 'Keep the headline at the top' }
  const out = await tool.run(tool.input.parse({ ...input, rule: 'Headline stays top left.' }), t)
  expect(out).toMatchObject({ status: 'ok' })
  const lessons = await readFile(join(t.sessionDir, 'work', 'LESSONS.md'), 'utf8')
  expect(lessons).toContain('Headline stays top left.')
})
