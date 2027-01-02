import { dirname } from 'node:path'
import { PROTECTED_FOLDERS } from '../project/paths'
import { SYSTEM_VALUES, SYSTEM_VALUE_PREFIXES } from './system-values'

/** Real paths (no links in them): macOS compares against the real path of a file. */
export type LockPaths = {
  projectDir: string
  /** Made for one run and removed after it. */
  tempDir: string
  /** Program files or folders outside the system that a command may read and run. */
  programs: readonly string[]
}

const SYSTEM_FOLDERS = [
  '/bin',
  '/sbin',
  '/usr/bin',
  '/usr/sbin',
  '/usr/lib',
  '/usr/libexec',
  '/usr/share',
  '/System/Library',
  '/System/Cryptexes',
  '/System/Volumes/Preboot/Cryptexes',
  '/Library/Apple/usr',
  '/Library/Developer/CommandLineTools',
  '/Applications/Xcode.app/Contents/Developer',
  '/private/var/db/dyld',
  '/private/var/db/timezone',
  '/private/var/select',
  '/private/etc/ssl',
]

const SYSTEM_FILES = [
  '/',
  '/private/etc/group',
  '/private/etc/localtime',
  '/private/etc/passwd',
  '/private/etc/shells',
  '/private/var/db/xcode_select_link',
  '/dev/null',
  '/dev/zero',
  '/dev/random',
  '/dev/urandom',
  '/dev/dtracehelper',
  '/dev/fd',
]

/** Seatbelt strings escape quotes and backslashes the way JSON does. */
/** What starts the lock; nothing inside may start it again. */
export const LOCK_PROGRAM = '/usr/bin/sandbox-exec'
/** The guard around the command: started by the lock program only. */
export const GUARD_SHELL = '/bin/ksh'
/** The helper (`guard-script.ts`): started by the guard only, because it alone may stop others in the lock. */
export const HELPER_SHELL = '/bin/dash'

const quote = (text: string): string => JSON.stringify(text)
const each = (filter: string, values: readonly string[]): string =>
  values.map((v) => `(${filter} ${quote(v)})`).join(' ')

const parentsOf = (path: string): string[] => {
  const up = dirname(path)
  return up === path ? [] : [up, ...parentsOf(up)]
}

/** `.git` → `\.[gG][iI][tT]`: the disk ignores letter case, so the rule must too. */
const anyCase = (name: string): string =>
  [...name]
    .map((c) => (/[a-z]/i.test(c) ? `[${c.toLowerCase()}${c.toUpperCase()}]` : `\\${c}`))
    .join('')

const PROTECTED = `/(${PROTECTED_FOLDERS.map(anyCase).join('|')})(/|$)`

/**
 * The macOS sandbox profile of the locked terminal (spec 067, ADR 0033 point 3). It starts from "refuse
 * everything", so what is not named here is blocked: network, other programs, the keychain, the clipboard and
 * every other folder. The last matching rule wins, so the refusals at the end beat the allowances above them.
 *
 * Less obvious refusals: copying by clone would bring links along; protected names are refused in the temp
 * folder too, or a folder holding them could be moved in; file flags and access lists could block "Go back";
 * leaving the command's session is refused, so most programs cannot outrun the clean-up (see `watch.ts`);
 * a command may stop only programs it started directly, so it cannot stop or freeze its own guard.
 */
export function buildLockProfile({ projectDir, tempDir, programs }: LockPaths): string {
  const open = [projectDir, tempDir]
  const parents = [
    ...new Set(
      [...open, ...programs, ...SYSTEM_FOLDERS, ...SYSTEM_FILES, '/private/tmp'].flatMap(parentsOf),
    ),
  ].sort()
  return `(version 1)
(deny default)
(allow process-fork)
(allow process-info* (target same-sandbox))
(allow signal (target self) (target children))
(allow signal (require-all (signal-number 0) (target same-sandbox)))
(allow signal (require-all (signal-number 9) (target same-sandbox) (process-path "${HELPER_SHELL}")))
(allow mach-task-name (target same-sandbox))
(allow sysctl-read ${each('sysctl-name', SYSTEM_VALUES)} ${each('sysctl-name-prefix', SYSTEM_VALUE_PREFIXES)})
(allow mach-lookup (global-name "com.apple.system.opendirectoryd.libinfo"))
(allow file-read-metadata ${each('literal', ['/etc', '/tmp', '/var', ...parents])})
(allow file-read* ${each('literal', SYSTEM_FILES)} (subpath "/dev/fd"))
(allow file-read* file-map-executable process-exec ${each('subpath', [...SYSTEM_FOLDERS, ...programs, ...open])})
(deny process-exec (literal "${LOCK_PROGRAM}"))
(deny process-exec (require-all (literal "${GUARD_SHELL}") (require-not (process-path "${LOCK_PROGRAM}"))))
(deny process-exec (require-all (literal "${HELPER_SHELL}") (require-not (process-path "${GUARD_SHELL}"))))
(allow file-write-data file-ioctl ${each('literal', ['/dev/null', '/dev/zero', '/dev/dtracehelper'])})
(allow file-write* ${each('subpath', open)})
(deny file-write* ${each('literal', open)})
(deny file-write* (require-all (require-any ${each('subpath', open)}) (regex #"${PROTECTED}")))
(deny file-write-create (require-not (require-any (vnode-type REGULAR-FILE) (vnode-type DIRECTORY))))
(deny file-link)
(deny file-clone)
(deny file-write-setugid)
(deny file-write-flags)
(deny file-write-acl)
(deny syscall-unix (syscall-number SYS_setsid))
`
}
