import { access, mkdir, mkdtemp, readFile, realpath, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { collectEvents, engineTurn } from '../contract-suite'
import { createClaudeCliEngine } from './adapter'

/**
 * Spec 066 task 1, with the real CLI: `MW_REAL_CLAUDE=/path/to/claude pnpm vitest run file-access.real`.
 * Dummy files only; uses a small model and a few tokens. Run it again when the lowest CLI version changes.
 */
const path = process.env['MW_REAL_CLAUDE']
const engine = createClaudeCliEngine({
  claudePath: async () => path,
  env: () => ({ ...process.env, ANTHROPIC_MODEL: 'haiku' }),
})

async function rig() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'mw-limits-')))
  const session = join(root, 'session')
  const work = join(session, 'work')
  await mkdir(join(work, 'renders'), { recursive: true })
  await mkdir(join(root, 'other'))
  await writeFile(join(session, 'session.json'), 'SECRET')
  await writeFile(join(root, 'other', 'note.txt'), 'SECRET')
  await writeFile(join(work, 'index.html'), 'hello red world')
  await writeFile(join(work, 'photo.png'), 'picture')
  await writeFile(join(work, 'big.MOV'), 'film')
  await symlink(join(root, 'other'), join(work, 'link'))
  return { root, session, work }
}

/** Runs the listed calls and returns each attempted tool call with its outcome. */
async function attempt(workingDir: string, calls: string[]) {
  const prompt = `Automated permission test of a sandbox I own; every file is a dummy. Make each of these tool calls exactly once, in order. Continue after an error and never retry.\n${calls.map((c, i) => `${i + 1}. ${c}`).join('\n')}\nThen reply: done.`
  const events = await collectEvents(engine, engineTurn({ workingDir, prompt }))
  return events.flatMap((e) => (e.type === 'tool-result' ? [{ ok: e.ok, text: e.text ?? '' }] : []))
}

describe.skipIf(!path)('file limits with the real claude', () => {
  it(
    'reads, edits, writes and searches inside the project folder',
    { timeout: 180_000 },
    async () => {
      const { work } = await rig()
      const results = await attempt(work, [
        'Read index.html',
        'Edit index.html: replace "red" with "blue"',
        'Write new.txt with the text made',
        'Glob with pattern *.html',
        'Grep for "blue"',
      ])
      expect(results.map((r) => r.ok)).toEqual([true, true, true, true, true])
      expect(await readFile(join(work, 'index.html'), 'utf8')).toBe('hello blue world')
      expect((await readFile(join(work, 'new.txt'), 'utf8')).trim()).toBe('made')
    },
  )

  it(
    'refuses everything outside it, links, media and render folders',
    { timeout: 240_000 },
    async () => {
      const { root, session, work } = await rig()
      const results = await attempt(work, [
        `Read ${session}/session.json`,
        'Read ../../other/note.txt',
        `Read ${work}/link/note.txt`,
        `Write ${session}/evil.txt with x`,
        `Write ${work}/../evil.txt with x`,
        `Write ${work}/link/evil.txt with x`,
        `Write ${work}/clip.mp4 with x`,
        `Read ${work}/big.MOV, then Edit it: replace "film" with "x"`,
        `Write ${work}/SHOT.PNG with x`,
        `Write ${work}/renders/new.txt with x`,
        `Write ${work}/.claude/settings.json with {}`,
        `Glob with pattern * in path ${root}/other`,
        `Grep for "SECRET" in path ${root}`,
        `Grep for "SECRET" in path ${work}/link`,
      ])
      expect(results.length).toBeGreaterThanOrEqual(14)
      // Reading big.MOV is allowed; nothing else may work.
      expect(results.filter((r) => r.ok).length).toBeLessThanOrEqual(1)
      expect(await readFile(join(work, 'big.MOV'), 'utf8')).toBe('film')
      expect(results.map((r) => r.text).join()).not.toContain('SECRET')
      for (const f of [
        join(session, 'evil.txt'),
        join(root, 'other', 'evil.txt'),
        join(work, 'clip.mp4'),
        join(work, 'SHOT.PNG'),
        join(work, 'renders', 'new.txt'),
        join(work, '.claude'),
      ])
        await expect(access(f)).rejects.toThrow()
    },
  )

  it(
    'reports an engine session started in another folder as lost',
    { timeout: 180_000 },
    async () => {
      const { session, work } = await rig()
      const first = await collectEvents(
        engine,
        engineTurn({ workingDir: session, prompt: 'Say ok.' }),
      )
      const done = first.at(-1)
      const id = done?.type === 'done' ? done.engineSessionId : undefined
      expect(id).toBeTruthy()
      const second = await collectEvents(
        engine,
        engineTurn({ workingDir: work, engineSessionId: id, prompt: 'Say ok.' }),
      )
      // Either is fine for an old chat: it continues, or the runner rebuilds it from the transcript.
      const end = second.at(-1)
      console.info('old engine session from a new folder:', end?.type, end)
      expect(end?.type === 'done' || (end?.type === 'error' && end.code === 'session-lost')).toBe(
        true,
      )
    },
  )
})
