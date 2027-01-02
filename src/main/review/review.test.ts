import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { beforeEach, describe, expect, it } from 'vitest'
import type { Quality, QualityItem } from '@shared/quality'
import { checkTheUnchecked, RECHECK_KIND } from '../quality/recheck'
import { noteFailedFinal } from '../quality/rounds'
import { saveQuality } from '../quality/store'
import { resetVerifyBudgets } from '../verify/budget'
import { fakeRunContext, fakeToolContext } from '../verify/testing/fake-context'
import type { FakeToolContext } from '../verify/testing/fake-context'
import { fakeHost } from '../verify/testing/fake-host'
import { fakeOutputs } from '../verify/testing/fake-outputs'
import type { Job } from '@shared/jobs'
import { StoppedByUser } from '../tools/stopped'
import { finishVersion, untilStopped, withGate } from './finish'
import { readResult, readReview, saveReview, skipReview } from './store'
import { fakeReviewer, fine, must } from './testing'

const SECRET = 'SECRET-REASONING'
let t: FakeToolContext
let outputId: string
const meta = {
  ...{ stage: 'final' as const, seconds: 10, width: 1920, height: 1080 },
  source: ['work/video/film/index.html'],
}
const ref = (versionId: string) => ({ sessionId: t.session.id, outputId, versionId })

async function gate(versionId: string, items: Partial<QualityItem>[] = []): Promise<void> {
  const q: Quality = {
    ...{ versionId, result: 'passed', checkedAt: '2027-01-02T10:00:00.000Z' },
    items: [
      { check: 'page', status: 'passed', message: 'Fine.', at: [] },
      ...items.map((i) => ({ message: 'x', at: [], ...i }) as QualityItem),
    ],
  }
  await mkdir(t.outputs.absolutePath(t.session.id, outputId, versionId), { recursive: true })
  await saveQuality(t.outputs, ref(versionId), q)
}
const ctx = () => fakeRunContext(t, { kind: 'video.render', lane: 'render', payload: {} })
const hostWith = (r: ReturnType<typeof fakeReviewer>) => ({
  ...fakeHost(),
  review: { reviewer: r.reviewer, userTexts: async () => ['Make a film about water.'] },
})
const finish = async (r: ReturnType<typeof fakeReviewer>, v = 'v1') =>
  (await finishVersion(hostWith(r), ctx(), ref(v), 'film')).quality

beforeEach(async () => {
  t = await fakeToolContext()
  t.outputs = fakeOutputs(await mkdtemp(join(tmpdir(), 'mw-review-test-')))
  const o = await t.outputs.create({
    ...{ sessionId: t.session.id, kind: 'video', title: 'Film', files: ['/x/final.mp4'], meta },
  })
  outputId = o.id
  const work = join(t.sessionDir, 'work')
  await mkdir(work, { recursive: true })
  await writeFile(join(work, 'DIRECTION.md'), 'Main idea: drink before you are thirsty')
  for (const f of ['DECISIONS.md', 'PLAN.md']) await writeFile(join(work, f), SECRET)
  await gate('v1')
})

describe('the review of a final', () => {
  it('shows only frames first, then the request, and never the reasoning of the director', async () => {
    const r = fakeReviewer(['It is about water.', fine()])
    const q = await finish(r)
    expect(q.result).toBe('passed')
    expect(r.asked).toHaveLength(2)
    expect(r.words(0)).toContain('[frame]')
    expect(r.words(0)).not.toContain('drink before')
    expect(r.words(1)).toContain('drink before you are thirsty')
    expect(r.words(1)).toContain('Make a film about water.')
    expect(r.words(0) + r.words(1)).not.toContain(SECRET)
    expect(q.review).toMatchObject({
      about: 'It is about water.',
      tokens: { input: 2000, output: 200 },
    })
  })
  it('does not pass with a problem that must be fixed, whatever the scores say', async () => {
    const scores = { idea: 10, story: 10, look: 10, motion: 10, clarity: 10 }
    const q = await finish(fakeReviewer(['x', fine({ scores, problems: [must('Same layout')] })]))
    expect(q.result).toBe('not-passed')
  })
  it('asks once more for a bad form, then the film is not reviewed', async () => {
    const good = fakeReviewer(['x', 'Looks great, ship it!', fine()])
    expect((await finish(good)).result).toBe('passed')
    await gate('v1')
    await t.outputs.addVersion({ sessionId: t.session.id, outputId }, ['/x/final.mp4'], meta)
    await gate('v2')
    const bad = fakeReviewer(['x', 'ship', '{"scores":1}'])
    expect((await finish(bad, 'v2')).result).toBe('not-reviewed')
  })
  it('waits at the usage limit, and only then is it taken up again', async () => {
    const until = '2027-01-02T12:00:00.000Z'
    const limit = { ok: false as const, kind: 'limit' as const, message: 'limit', until }
    expect((await finish(fakeReviewer([limit]))).result).toBe('waiting')
    const taken = (now: string) =>
      checkTheUnchecked(t.outputs, async () => undefined, { now: new Date(now), boot: false })
    expect(await taken('2027-01-02T11:00:00.000Z')).toBe(0)
    expect(await taken('2027-01-02T12:01:00.000Z')).toBe(1)
    expect((await finish(fakeReviewer(['x', fine()]))).result).toBe('passed')
    expect(await taken('2027-01-02T13:00:00.000Z')).toBe(0)
  })
  it('does not review a broken film, and never marks a skipped one as passed', async () => {
    await gate('v1', [{ check: 'fonts', status: 'failed' }])
    const r = fakeReviewer([])
    expect((await finish(r)).result).toBe('not-passed')
    expect(r.asked).toHaveLength(0)
    await gate('v1')
    await saveReview(t.outputs, ref('v1'), { status: 'waiting', for: 'turn' })
    await skipReview(t.sessionDir, 'film', 'skip the review please')
    expect((await finish(r)).result).toBe('not-reviewed')
    expect(r.asked).toHaveLength(0)
  })
  it('may accept a generic finding with a reason', async () => {
    await gate('v1', [{ check: 'headline-place', status: 'failed' }])
    const reason = 'The fixed headline is the joke.'
    const generic = [{ check: 'headline-place' as const, accept: true, reason }]
    const q = await finish(fakeReviewer(['x', fine({ generic })]))
    expect(q.result).toBe('passed')
    expect(q.items.find((i) => i.check === 'headline-place')?.accepted).toBe(reason)
  })
  it('passes a cancel on and saves nothing', async () => {
    const stop = new AbortController()
    const r = fakeReviewer([])
    const reviewer = {
      open: async () => {
        stop.abort()
        return r.reviewer.open('', stop.signal)
      },
    }
    const host = { ...fakeHost(), review: { reviewer, userTexts: async () => [] } }
    await expect(
      finishVersion(host, { ...ctx(), signal: stop.signal }, ref('v1')),
    ).rejects.toThrow()
    expect(await readReview(t.outputs, ref('v1'))).toBeUndefined()
  })
  it('tries once more when the reviewer fails, and then says so', async () => {
    const dead = { ok: false as const, kind: 'failed' as const, message: 'It crashed.' }
    expect((await finish(fakeReviewer([dead, 'x', fine()]))).result).toBe('passed')
    await saveReview(t.outputs, ref('v1'), { status: 'waiting', for: 'turn' })
    const q = await finish(fakeReviewer([dead, dead, 'x', fine()]))
    expect(q).toMatchObject({ result: 'not-reviewed', review: { why: 'It crashed.' } })
  })
  it('goes on after a quit, but not after the user stopped it', async () => {
    const run = async (reason?: Error) => {
      await saveReview(t.outputs, ref('v1'), { status: 'waiting', for: 'turn' })
      const stop = new AbortController()
      const work = untilStopped({ outputs: t.outputs, signal: stop.signal }, [ref('v1')], () => {
        stop.abort(reason)
        return Promise.reject(new Error('Cancelled'))
      })
      await expect(work).rejects.toThrow('Cancelled')
      return checkTheUnchecked(t.outputs, async () => undefined)
    }
    expect(await run()).toBe(1)
    expect(await run(new StoppedByUser())).toBe(0)
  })
  it('does not review old finals by itself, nor queue one twice', async () => {
    const count = (jobs: Job[] = []) =>
      checkTheUnchecked(t.outputs, async () => undefined, { jobs: async () => jobs })
    expect(await count()).toBe(0)
    await saveReview(t.outputs, ref('v1'), { status: 'waiting', for: 'turn' })
    expect(await count()).toBe(1)
    const job = { kind: RECHECK_KIND, status: 'queued', payload: ref('v1') } as unknown as Job
    expect(await count([job])).toBe(0)
  })
})

describe('the one fix round', () => {
  const render = (r: ReturnType<typeof fakeReviewer>, versionId: string) => {
    const done = { summary: 'Rendered.', handles: [{ outputId, versionId }] }
    return withGate(hostWith(r), ctx(), t.session.id, done, 'film')
  }
  const second = async () => {
    await t.outputs.addVersion({ sessionId: t.session.id, outputId }, ['/x/final.mp4'], meta)
    await gate('v2')
  }
  it('compares the new version with the old one and checks each earlier problem', async () => {
    const one = await render(fakeReviewer(['x', fine({ problems: [must('Same layout')] })]), 'v1')
    expect(one.summary).toContain('render the final once more')
    await second()
    const earlier = [{ n: 1, state: 'fixed' as const }]
    const r = fakeReviewer(['A: water\nB: water', '{"better":"same"}', fine({ earlier })])
    await render(r, 'v2')
    expect(r.words(0)).toMatch(/Version A[\s\S]+Version B/)
    expect(r.words(0) + r.words(1)).not.toMatch(/new|older|previous version/i)
    expect(r.words(2)).toContain('1. (2.0 s) Same layout')
    const q = await readResult(t.outputs, ref('v2'))
    expect(q).toMatchObject({
      result: 'passed',
      review: {
        earlier: [{ what: 'Same layout', state: 'fixed' }],
        compared: { versionId: 'v1', better: 'same' },
      },
    })
  })
  it('stops after the second failure and shows the better version', async () => {
    await render(fakeReviewer(['x', fine({ problems: [must('Same layout')] })]), 'v1')
    await second()
    const problems = [must('Worse now')]
    const script = fakeReviewer(['A: w\nB: w', '{"better":"same"}', fine({ problems })])
    const out = await render(script, 'v2')
    expect(out.summary).toContain('ask how to go on')
    expect(out.summary).not.toContain('once more')
  })
  it('shows the old version again when the new one is worse and does not pass', async () => {
    await render(fakeReviewer(['x', fine({ problems: [must('Same layout')] })]), 'v1')
    await second()
    const review = (better: 'this' | 'that') => ({
      ...{ status: 'reviewed' as const, reviewedAt: '2027-01-02T10:00:00.000Z', about: 'x' },
      ...{ answer: fine({ problems: [must('Worse now')] }), earlier: [] },
      ...{ compared: { versionId: 'v1', better }, tokens: { input: 1, output: 1 } },
    })
    await saveReview(t.outputs, ref('v2'), review('that'))
    expect((await render(fakeReviewer([]), 'v2')).summary).toContain('v1 is the better')
    expect((await t.outputs.get(t.session.id, outputId))?.current).toBe('v1')
  })
  it('shows the old version again when the new one is broken', async () => {
    await render(fakeReviewer(['x', fine({ problems: [must('Same layout')] })]), 'v1')
    await second()
    await gate('v2', [{ check: 'fonts', status: 'failed' }])
    expect((await render(fakeReviewer([]), 'v2')).summary).toContain('v1 is the better')
  })
  it('does not compare the videos of one batch with each other', async () => {
    await render(fakeReviewer(['x', fine({ problems: [must('Same layout')] })]), 'v1')
    const source = ['work/video/film/batch/002/index.html']
    await t.outputs.addVersion({ sessionId: t.session.id, outputId }, ['/x/f.mp4'], {
      ...{ ...meta, source },
    })
    await gate('v2')
    const r = fakeReviewer(['x', fine()])
    await render(r, 'v2')
    expect(r.asked).toHaveLength(2)
  })
  it('does not compare after a new message of the user', async () => {
    await render(fakeReviewer(['x', fine({ problems: [must('Same layout')] })]), 'v1')
    await second()
    await resetVerifyBudgets(t.sessionDir)
    const r = fakeReviewer(['x', fine()])
    await render(r, 'v2')
    expect(r.asked).toHaveLength(2)
    expect(await noteFailedFinal(t.sessionDir, 'film')).toBe(1)
  })
})
