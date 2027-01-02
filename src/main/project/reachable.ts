import { chmod, lstat, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { PROTECTED_FOLDERS } from './paths'

const FILE = 0o600
const FOLDER = 0o700

const tooDeep = (e: unknown): boolean =>
  e instanceof Error && 'code' in e && e.code === 'ENAMETOOLONG'

/**
 * Gives the app access to everything in a project again: a script can leave files nobody may read, and a restore
 * point, and "Go back" with it, would fail on them. It only changes permissions and **never deletes**: it runs
 * before a restore point exists. Returns what macOS cannot open because its path is too
 * long. Never follows a link, skips render output, and passes over what other programs change meanwhile.
 */
export async function makeReachable(path: string): Promise<string[]> {
  try {
    const info = await lstat(path)
    const folder = info.isDirectory()
    if (!folder && !info.isFile()) return []
    const need = folder ? FOLDER : FILE
    if ((info.mode & need) !== need) await chmod(path, (info.mode & 0o777) | need)
    if (!folder) return []
    const deep: string[] = []
    for (const name of await readdir(path))
      if (!PROTECTED_FOLDERS.includes(name.toLowerCase()))
        deep.push(...(await makeReachable(join(path, name))))
    return deep
  } catch (e) {
    return tooDeep(e) ? [path] : [] // else gone meanwhile, or locked by the user: theirs to decide
  }
}
