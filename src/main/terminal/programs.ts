import { chmod, mkdir, realpath, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

/** Name on the command line → absolute path of the program, or undefined when it is not installed. */
export type Programs = { node: string; ffmpeg?: string | undefined; ffprobe?: string | undefined }

/** What a program needs to read to start: the whole app for the app's own node, else just the file. */
export const readableFor = (file: string): string =>
  /^.*?\.app(?=\/Contents\/)/.exec(file)?.[0] ?? file

const shellQuote = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`

/** The folder of small starters that goes first on the PATH. */
const STARTERS = 'bin'

/**
 * Writes one starter per program into the run's temp folder, so `node`, `ffmpeg` and `ffprobe` work by name
 * wherever they are installed. Returns their real paths for the lock profile.
 */
export async function writeStarters(tempDir: string, programs: Programs): Promise<string[]> {
  const dir = join(tempDir, STARTERS)
  await mkdir(dir, { recursive: true })
  const found = Object.entries(programs).filter((p): p is [string, string] => Boolean(p[1]))
  return Promise.all(
    found.map(async ([name, path]) => {
      const file = await realpath(path)
      const starter = join(dir, name)
      await writeFile(starter, `#!/bin/sh\nexec ${shellQuote(file)} "$@"\n`)
      await chmod(starter, 0o755)
      return readableFor(file)
    }),
  )
}

/**
 * The whole environment of a command: nothing is passed on from the app, so no key or token can leak. The
 * temp folder is its home folder.
 */
export const lockedEnv = (tempDir: string): Record<string, string> => ({
  PATH: [join(tempDir, STARTERS), '/usr/bin', '/bin', '/usr/sbin', '/sbin'].join(':'),
  HOME: tempDir,
  TMPDIR: tempDir,
  LANG: 'en_US.UTF-8',
  SHELL: '/bin/bash',
  // The app's own program runs as plain Node; real Node ignores it.
  ELECTRON_RUN_AS_NODE: '1',
  // macOS would otherwise write history and session files into the home folder.
  SHELL_SESSIONS_DISABLE: '1',
  DO_NOT_TRACK: '1',
})
