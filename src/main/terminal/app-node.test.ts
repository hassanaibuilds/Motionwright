import { createRequire } from 'node:module'
import { expect, it } from 'vitest'
import { createTerminal } from '.'
import { createLockKit } from './lock-kit'

const FFMPEG = process.env['MW_FFMPEG_DIR']

/** `MW_FFMPEG_DIR=<userData>/tools`: the app downloads them, the repo does not. */
it.skipIf(!FFMPEG)('makes and measures a video with the real ffmpeg', async () => {
  const kit = await createLockKit()
  const programs = async () => ({
    node: process.execPath,
    ffmpeg: `${FFMPEG}/ffmpeg/6.1.1/ffmpeg`,
    ffprobe: `${FFMPEG}/ffprobe/6.1.1/ffprobe`,
  })
  const r = await createTerminal({ programs }).run({
    projectDir: kit.projectDir,
    command:
      'ffmpeg -v error -f lavfi -i testsrc=d=2:s=320x180 -c:v libx264 a.mp4; ffprobe -v error -show_entries format=duration -of csv=p=0 a.mp4',
    timeoutMs: 30_000,
    signal: new AbortController().signal,
  })
  expect(r).toEqual({ code: 0, output: '2.000000' })
  await kit.remove()
})

it.runIf(process.platform === 'darwin')("runs the app's own program as node", async () => {
  const electron: unknown = createRequire(import.meta.url)('electron')
  const kit = await createLockKit()
  const terminal = createTerminal({ programs: async () => ({ node: String(electron) }) })
  const script = `const {execFileSync}=require("child_process");console.log(process.versions.electron>"0", execFileSync("node",["-p","1+1"])+"", os.totalmem()>0)`
  const r = await terminal.run({
    projectDir: kit.projectDir,
    command: `node -e '${script}'`,
    timeoutMs: 30_000,
    signal: new AbortController().signal,
  })
  expect(r).toEqual({ code: 0, output: 'true 2\n true' })
  await kit.remove()
})
