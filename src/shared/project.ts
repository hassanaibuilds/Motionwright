import { z } from 'zod'

/** Version of the `PROJECT.json` shape. */
export const PROJECT_VERSION = 1

/** One finished piece of work and the file that proves it, relative to the project folder. */
export const FinishedItem = z.object({
  item: z.string().trim().min(1).max(200),
  file: z.string().trim().min(1).max(300),
})
export type FinishedItem = z.infer<typeof FinishedItem>

/** `PROJECT.json`: the facts about a project the app itself reads (spec 066). The rest is Markdown. */
export const ProjectInfo = z.object({
  version: z.number().int().min(1).default(PROJECT_VERSION),
  /** BCP 47 language of the words on screen and in the voice, for example `en` or `ur`. */
  language: z
    .string()
    .regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/, 'A language code like en or ur.')
    .default('en'),
  textDirection: z.enum(['ltr', 'rtl']).default('ltr'),
  finished: z.array(FinishedItem).max(500).default([]),
})
export type ProjectInfo = z.infer<typeof ProjectInfo>

/** One project file that differs between two moments; `path` is relative to the project folder, with `/`. */
export const FileChange = z.object({
  path: z.string().min(1),
  change: z.enum(['added', 'changed', 'deleted']),
})
export type FileChange = z.infer<typeof FileChange>

/** Files listed in one `changes` chat block. */
export const MAX_LISTED_CHANGES = 200
