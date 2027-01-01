import { readFile, readdir, stat, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createTerminal } from '.'
import { createLockKit, nap, runInKit, running } from './lock-kit'
import type { LockKit } from './lock-kit'

/** Ways out found by the independent review of spec 067. */
describe.runIf(process.platform === 'darwin')('escapes found in review', () => {
  let kit: LockKit
  beforeAll(async () => {
    kit = await createLockKit()
  })
  afterAll(() => kit.remove())
  const detached = (code: string) =>
    `perl -MPOSIX -e 'fork && exit; POSIX::setsid(); ${code}' </dev/null >/dev/null 2>&1`

  it('cannot bring links in by cloning a folder', async () => {
    await symlink('/etc', join(kit.projectDir, 'mine'))
    const clone = `perl -e '$a="mine\\0"; $b="copy\\0"; print "rc ", syscall(462, -2, $a, -2, $b, 1)'`
    const r = await kit.run(`${clone}; cp -R mine copy2; cp DIRECTION.md plain.md && cat plain.md`)
    expect(r.out).toContain('rc -1')
    expect(r.out).toContain('calm and slow')
    expect((await readdir(kit.projectDir)).filter((n) => n.startsWith('copy'))).toEqual([])
  })

  it('cannot move a protected folder in from the temp folder', async () => {
    await kit.run(
      'mkdir -p "$TMPDIR/s/.claude" "$TMPDIR/s/renders"; echo x > "$TMPDIR/s/.git"; mv "$TMPDIR/s" moved',
    )
    expect(await readdir(join(kit.projectDir, 'moved')).catch(() => [])).toEqual([])
  })

  it('cannot stop or freeze its guard, and a detached program still ends', async () => {
    const r = await runInKit(
      kit,
      `${detached(`exec "sleep", "${nap(52)}"`)}; kill -9 $PPID; kill -STOP $(($$+1)) $(($$+2)); bash -c 'kill -9 -1'; sleep 0.2; echo end`,
    )
    expect(r).toMatchObject({ code: 0 })
    expect(r.output).toMatch(/not permitted[^]*end$/)
    expect(running(nap(52))).toBe(0)
  })

  it('can still stop a program it started itself', async () => {
    const r = await runInKit(kit, 'sleep 60 & kill $!; wait $! 2>/dev/null; echo "$?"')
    expect(r.output).toContain('143')
  })

  it('leaves no file the app cannot read, change or put back', async () => {
    const terminal = createTerminal({ programs: async () => ({ node: process.execPath }) })
    const r = await terminal.run({
      projectDir: kit.projectDir,
      command: `mkdir -p shut/in && echo x > shut/in/f && chmod 000 shut/in/f shut; chflags uchg DIRECTION.md; chmod +a 'everyone deny read' DIRECTION.md; mkdir "$HOME/z" && chmod 000 "$HOME/z"`,
      timeoutMs: 20_000,
      signal: new AbortController().signal,
    })
    expect(r.output.match(/not permitted/g)).toHaveLength(2)
    expect(await readFile(join(kit.projectDir, 'shut/in/f'), 'utf8')).toBe('x\n')
    await writeFile(join(kit.projectDir, 'DIRECTION.md'), 'changed')
    expect((await stat(join(kit.projectDir, 'shut'))).mode & 0o700).toBe(0o700)
  })

  it('has no shared memory with other programs', async () => {
    const r = await kit.run(
      `python3 -c 'import ctypes; l=ctypes.CDLL(None); print("fd", l.shm_open(b"/mw-probe", 0x202, 0o600), l.shm_open(b"apple.shm.notification_center", 0))' || echo fd -1 -1`,
    )
    expect(r.out).toContain('fd -1 -1')
  })

  it('ends everything when the app quits', async () => {
    const terminal = createTerminal({ programs: async () => ({ node: process.execPath }) })
    const going = terminal.run({
      projectDir: kit.projectDir,
      command: `${detached(`exec "sleep", "${nap(53)}"`)}; sleep ${nap(53)}`,
      timeoutMs: 20_000,
      signal: new AbortController().signal,
    })
    while (running(nap(53)) < 2) await sleep(50)
    await terminal.stop()
    expect(await going).toMatchObject({ stopped: 'cancelled' })
    expect(running(nap(53))).toBe(0)
  })
})
