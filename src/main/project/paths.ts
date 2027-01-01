import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'

/**
 * The project folder (ADR 0033, spec 066): the one folder of a chat the director may edit. It is the `work`
 * folder the creative tools already use; `session.json`, the chat log and restore points stay outside it.
 */
export const projectDir = (sessionDir: string): string => join(sessionDir, 'work')

/** The project folder, made when missing. */
export const ensureProjectDir = async (sessionDir: string): Promise<string> => {
  const dir = projectDir(sessionDir)
  await mkdir(dir, { recursive: true })
  return dir
}
