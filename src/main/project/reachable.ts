import { execFile } from 'node:child_process'
import { chmod, lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { PROTECTED_FOLDERS } from './paths'

const FILE = 0o600
const FOLDER = 0o700
/** macOS cannot open longer paths (1,024 bytes); some room is left for the file name. */
const PATH_MAX = 760

/**
 * Makes sure the app can read, change and put back everything in a project. A script can leave files nobody may
 * read, or folders nested too deeply to open; a restore point, and "Go back" with it, would fail on them.
 * Permissions are given back; too deep folders are removed and returned. Never follows a link, skips render
 * output, and passes over what other programs change meanwhile.
 */
export async function makeReachable(path: string): Promise<string[]> {
  try {
    const info = await lstat(path)
    const folder = info.isDirectory()
    if (!folder && !info.isFile()) return []
    if (folder && Buffer.byteLength(path) > PATH_MAX) {
      // `rm` steps down folder by folder, so it can go where a full path cannot.
      await promisify(execFile)('/bin/rm', ['-rf', path])
      return [path]
    }
    const need = folder ? FOLDER : FILE
    if ((info.mode & need) !== need) await chmod(path, (info.mode & 0o777) | need)
    if (!folder) return []
    const removed: string[] = []
    for (const name of await readdir(path))
      if (!PROTECTED_FOLDERS.includes(name.toLowerCase()))
        removed.push(...(await makeReachable(join(path, name))))
    return removed
  } catch {
    return [] // gone meanwhile, or locked by the user: theirs to decide
  }
}
