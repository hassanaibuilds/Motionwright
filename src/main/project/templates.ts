import type { SessionState } from '@shared/sessions'
import { ProjectInfo } from '@shared/project'

/** The project record (ADR 0034): the files every project starts with, `INDEX.md` first. */
export const RECORD_FILES = [
  'INDEX.md',
  'DIRECTION.md',
  'DECISIONS.md',
  'FACTS.md',
  'PLAN.md',
  'LESSONS.md',
  'HISTORY.md',
  'PROJECT.json',
] as const
export type RecordFile = (typeof RECORD_FILES)[number]

/** What an older chat already knew; it fills the new files once. */
export type Seed = Pick<SessionState, 'brief' | 'notes' | 'plan'>

const INDEX = `# Project index

Read this first, then only the files the task needs. Add every new file here.

| File | Holds |
| --- | --- |
| DIRECTION.md | Main idea, audience, goal, style, limits, what to avoid |
| DECISIONS.md | What was approved, rejected or changed, with the reason. Only add to it. |
| FACTS.md | Claims with their source; what is real and what is illustrative |
| PLAN.md | Now: the open question, the next action, what is finished. Rewrite it, do not log. |
| LESSONS.md | The user's corrections in their own words, and the rule that follows |
| HISTORY.md | One line per finished video, so the next one is different |
| PROJECT.json | Language, text direction and finished work with its files (the app reads this) |
`

const DIRECTION = `# Direction

- Main idea:
- Audience:
- Goal:
- Destination:
- Length:
- Tone and style:
- Must include:
- Limits:
- Avoid:
- Assumed (chosen without asking):
`

const DECISIONS = `# Decisions

One line each, newest last: date, subject, decision, reason. Never change or remove a line. For the same
subject the newest line wins.

`

const FACTS = `# Facts

One line each: the claim, its source, and real or illustrative.
`

const PLAN = `# Plan

- Open question:
- Next action:
- Finished:
`

const LESSONS = `# Lessons

One line each: what the user said, the rule, how to check it.
`

const HISTORY = `# Finished videos

One line each, newest last, starting with "- ": name; opening; structure; main shot; camera; sound; ending.

`

const oneLine = (text: string): string => text.replace(/\s*\n\s*/g, ' ').trim()

/** The first content of each record file. An older chat's brief, notes and plan are copied in whole. */
export const recordTemplates = (seed: Seed): Record<RecordFile, string> => ({
  'INDEX.md': INDEX,
  'DIRECTION.md': seed.brief.trim()
    ? `${DIRECTION}\n## Brief from earlier in this chat\n\n${seed.brief.trim()}\n`
    : DIRECTION,
  'DECISIONS.md': `${DECISIONS}${seed.notes.map((n) => `- (earlier note) ${oneLine(n)}\n`).join('')}`,
  'FACTS.md': FACTS,
  'PLAN.md': seed.plan.length
    ? `${PLAN}\n## Steps from earlier in this chat\n\n${seed.plan.map((s) => `- [${s.done ? 'x' : ' '}] ${oneLine(s.title)}\n`).join('')}`
    : PLAN,
  'LESSONS.md': LESSONS,
  'HISTORY.md': HISTORY,
  'PROJECT.json': `${JSON.stringify(ProjectInfo.parse({}), null, 2)}\n`,
})
