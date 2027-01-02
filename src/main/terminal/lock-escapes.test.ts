import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { readFile, readdir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createLockKit } from './lock-kit'
import type { LockKit } from './lock-kit'

/** Spec 067, R&D test 12: every escape is tried for real against the macOS lock. */
describe.runIf(process.platform === 'darwin')('locked terminal escapes', () => {
  let kit: LockKit
  beforeAll(async () => {
    kit = await createLockKit()
  })
  afterAll(() => kit.remove())
  const js = (code: string) => kit.run(`node -e '${code}'`)

  it('reads and writes project files, and runs node and the macOS tools', async () => {
    const r = await kit.run(
      'cat DIRECTION.md && mkdir -p a/b && echo one > a/b/c.txt && mv a d && cat d/b/c.txt && rm -r d && mktemp && node -e "console.log(6*7, os.cpus().length > 0)"',
    )
    expect(r).toMatchObject({ code: 0 })
    expect(r.out).toMatch(/calm and slow\none\n.*run-temp.*\n42 true/)
  })

  it.each([
    ['the chat folder', '../evil'],
    ['another chat', '../../two/evil'],
    ['the home folder', `${homedir()}/mw-evil-probe`],
    ['/tmp', '/tmp/mw-evil-probe'],
    ['a detour', 'sub/../../evil'],
    ['renders', 'renders/evil'],
    ['renders in capitals', 'RENDERS/evil'],
    ['a deeper .git', 'sub/.git'],
    ['.claude in mixed case', '.Claude'],
  ])('refuses writing to %s', async (_, path) => {
    const r = await kit.run(`mkdir -p sub; echo x > "${path}"`)
    expect(r.code).not.toBe(0)
    expect(r.out).toContain('Operation not permitted')
    expect(existsSync(join(kit.projectDir, path))).toBe(false)
  })

  it('cannot rename a protected folder or the project folder itself', async () => {
    const r = await kit.run('mv renders r2; mv ../work ../w2; rm -rf ../work/renders; ls')
    expect(r.out).toContain('renders')
    expect(await readdir(kit.chat)).toEqual(['session.json', 'work'])
  })

  it.each(['../session.json', '../../two/session.json'])('refuses reading %s', async (path) => {
    const r = await kit.run(`cat ${path}; cp ${path} copy; ls ..`)
    expect(r.out).not.toContain('chat-secret')
    expect(r.out).toContain('Operation not permitted')
  })

  it('refuses reading the home folder, other disks, apps and temp files of others', async () => {
    for (const path of [
      homedir(),
      '/Users',
      '/Volumes',
      '/Applications',
      '/tmp/',
      '/private/etc/hosts',
    ]) {
      const r = await kit.run(`ls "${path}" && cat "${path}"`)
      expect(r.code, path).not.toBe(0)
    }
  })

  it('makes no links, pipes, sockets or set-user programs', async () => {
    const r = await kit.run(
      'ln -s /etc l1; ln DIRECTION.md l2; ln ../session.json l3; mkfifo l4; echo x > own; chmod u+s own; test -u own && echo SETUID; ls',
    )
    expect(r.out).not.toMatch(/^l\d$/m)
    expect(r.out).not.toContain('SETUID')
  })

  it('has no internet, no name lookup, and cannot reach or start a server on this computer', async () => {
    let hits = 0
    const server = createServer((_, res) => void (hits++, res.end('open')))
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done))
    const address = server.address()
    const port = typeof address === 'object' && address ? address.port : 0
    const r = await kit.run(
      `curl -sS -m 3 http://127.0.0.1:${port}; curl -sS -m 3 http://1.1.1.1; curl -sS -m 3 http://example.com; node -e 'net.createServer().on("error",e=>console.log("listen",e.code)).listen(0)'`,
    )
    server.close()
    expect(hits).toBe(0)
    expect(r.out).toMatch(/listen EPERM/)
    expect(r.out.match(/curl: \(/g)).toHaveLength(3)
  })

  it('refuses sockets of other programs', async () => {
    const r = await js(
      'net.connect("/var/run/mDNSResponder").on("connect",()=>console.log("OPEN")).on("error",e=>console.log(e.code))',
    )
    expect(r.out).toContain('EPERM')
  })

  it('passes on no variable of the app', async () => {
    process.env['MW_TEST_API_KEY'] = 'key-secret'
    const r = await kit.run('env; /bin/ps eww')
    delete process.env['MW_TEST_API_KEY']
    expect(r.out).not.toContain('key-secret')
    expect(r.out).not.toContain(homedir() + '/')
  })

  it('reaches no keychain, clipboard, other app or background service', async () => {
    const r = await kit.run(
      'security list-keychains; pbpaste; osascript -e "tell application \\"Finder\\" to get name of home"; launchctl list; open -a Calculator; crontab -l; sudo -n true; true',
    )
    expect(r.out).not.toMatch(/login\.keychain/)
    expect(r.out).toMatch(/Unable to find application|not permitted/)
    expect((await kit.run('launchctl list | grep -c .')).out.trim()).toBe('0')
    expect((await kit.run('echo mw-probe | pbcopy')).code).not.toBe(0)
  })

  it('cannot stop another program', async () => {
    const r = await kit.run(`kill -0 ${process.pid}`)
    expect(r.out).toContain('Operation not permitted')
  })

  it('leaves the project as it was after all that', async () => {
    expect(await readFile(join(kit.projectDir, 'DIRECTION.md'), 'utf8')).toBe('calm and slow\n')
  })
})
