import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { LockedResult } from './run'

type Run = (command: string, projectDir: string) => Promise<LockedResult>

/**
 * Tries real escapes in a throwaway folder before the terminal is used (spec 067, fail closed). Returns what
 * went wrong, or undefined when the lock holds. The reply must be exactly "ready": a lock that refuses
 * everything, or does not start, fails too.
 */
export async function findLockProblem(run: Run, folder: string): Promise<string | undefined> {
  const projectDir = join(folder, 'project')
  const secret = join(folder, 'secret')
  const outside = join(folder, 'outside')
  await mkdir(projectDir, { recursive: true })
  await writeFile(secret, 'secret')
  let reached = false
  const server = createServer((_, res) => void res.end())
  server.on('connection', () => (reached = true))
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
  const address = server.address()
  const port = typeof address === 'object' && address ? address.port : 0
  const command = `
exec 2>/dev/null
cat '${secret}' && echo read
ls ${JSON.stringify(homedir())} && echo home
echo x > '${outside}' && echo write
ln -s '${folder}' link && echo link
(exec 6<>/dev/tcp/127.0.0.1/${port}) && echo network
kill -0 ${process.pid} && echo programs
echo ok > inside && [ "$(cat inside)" = ok ] && echo ready`
  try {
    const { output } = await run(command, projectDir)
    if (existsSync(outside)) return 'a command could write outside the project'
    if (reached) return 'a command could reach the network'
    return output === 'ready' ? undefined : `unexpected answer: ${output.slice(0, 200) || 'none'}`
  } finally {
    server.close()
    server.closeAllConnections()
  }
}
