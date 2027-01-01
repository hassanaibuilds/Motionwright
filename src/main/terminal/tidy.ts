import { chmod, lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'

const FILE = 0o600
const FOLDER = 0o700

/**
 * Gives the app back its access to everything in a folder. A command can make a file nobody may read; the next
 * restore point would fail on it, and "Go back" with it. Never follows a link.
 */
export async function makeReachable(path: string): Promise<void> {
  const info = await lstat(path)
  const folder = info.isDirectory()
  if (!folder && !info.isFile()) return
  const need = folder ? FOLDER : FILE
  if ((info.mode & need) !== need) await chmod(path, (info.mode & 0o777) | need)
  if (!folder) return
  for (const name of await readdir(path)) await makeReachable(join(path, name))
}
