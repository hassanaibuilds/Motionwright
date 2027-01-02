import { z } from 'zod'
import { FileChange } from '../../project'

/** IPC channels of a chat's project folder (spec 066). */
export const projectContract = {
  /**
   * "Go back": puts the project files and the plan back to restore point `turnId` (a `changes` block's
   * `pointId`). Refused while a turn or a job of the chat is active. Can itself be undone.
   */
  'project:restore': {
    input: z.object({ sessionId: z.uuid(), turnId: z.string().min(1) }),
    output: z.object({ changed: z.array(FileChange) }),
  },
  /** Shows the project folder in Finder or Explorer. */
  'project:openFolder': { input: z.object({ sessionId: z.uuid() }), output: z.void() },
} as const
