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
  /** Starts a program in a session of its own. */
  const detached = (program: string, arg: string) =>
    `node -e 'require("child_process").spawn("${program}",["${arg}"],{detached:true,stdio:"ignore",env:{}}).unref()'`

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
      `${detached('sleep', nap(52))}; kill -9 $PPID; kill -STOP $(($$+1)) $(($$+2)); bash -c 'kill -9 -1'; sleep 0.2; echo end`,
    )
    expect(r).toMatchObject({ code: 0 })
    expect(r.output).toMatch(/not permitted[^]*end$/)
    expect(running(nap(52))).toBe(0)
  })

  it('ends a detached program that keeps replacing itself', async () => {
    const late = join(kit.projectDir, 'late')
    const hop = `$SIG{CHLD}="IGNORE"; $t=time; while(time-$t<4){ fork && exit; select(undef,undef,undef,0.002) } open(F,">late")`
    await writeFile(join(kit.projectDir, 'hop.pl'), hop)
    // Same group all the time, and a new session for every step through the flag setsid itself cannot stop.
    const again = `import os,sys,time
if time.time()<float(sys.argv[1]): os.posix_spawn(sys.executable,[sys.executable,"-S","hop.py",sys.argv[1]],os.environ,setsid=True)
else: open("late","w")`
    await writeFile(join(kit.projectDir, 'hop.py'), again)
    // A new group for every step, without a pause.
    const groups = `$SIG{CHLD}="IGNORE"; $t=time; while(time-$t<4){ fork && exit; setpgrp(0,0) } open(F,">late")`
    await writeFile(join(kit.projectDir, 'groups.pl'), groups)
    const starts = [
      detached('perl', 'hop.pl'),
      detached('perl', 'groups.pl'),
      '{ perl groups.pl & }',
      '/usr/bin/python3 -S hop.py $(($(date +%s)+4)) 2>/dev/null',
    ]
    for (const start of starts)
      expect(await runInKit(kit, `${start}; echo started`)).toMatchObject({
        code: 0,
        output: 'started',
      })
    await sleep(5_500)
    expect(await stat(late).catch(() => 'absent')).toBe('absent')
  }, 20_000)

  it('cannot start the shells of its guard, in any way, or use a copy to stop others', async () => {
    const tries = ['dash', 'ksh'].map((shell) => {
      const at = `/bin/${shell}`
      return `${at} -c 'echo ran'; printf '#!${at}\necho ran\n' > k-${shell}; chmod +x k-${shell}; ./k-${shell}; perl -e 'exec "${at}","-c","echo ran"'; /usr/bin/sandbox-exec -p '(version 1)(allow default)' ${at} -c 'echo ran'`
    })
    const copy = `cp /bin/dash mine; (sleep 9 & echo $! > pid); ./mine -c 'kill -9 $(cat pid)' || echo refused`
    const r = await kit.run(`${tries.join('; ')}; ${copy}; echo end`)
    expect(r.out).not.toMatch(/^ran$/m)
    expect(r.out).toMatch(/refused[^]*end$/m)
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
      command: `${detached('sleep', nap(53))}; sleep ${nap(53)}`,
      timeoutMs: 20_000,
      signal: new AbortController().signal,
    })
    while (running(nap(53)) < 2) await sleep(50)
    await terminal.stop()
    expect(await going).toMatchObject({ stopped: 'cancelled' })
    expect(running(nap(53))).toBe(0)
  })
})
