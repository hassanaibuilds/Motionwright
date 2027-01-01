import { PackManifest } from '@shared/tools/manifest'
import { notImplemented } from '../../../harness/not-implemented'
import type { Terminal } from '../../../terminal'
import type { PackDefinition } from '../../types'
import { createTerminalRun } from './run'

export const terminalManifest = PackManifest.parse({
  id: 'terminal',
  title: 'Terminal',
  summary:
    'Runs scripts and ffmpeg on the project, locked to the project folder, without internet.',
  tier: 'free',
  version: '1.0.0',
})

const SKILL =
  'terminal_run is core: always listed where it exists. Each command starts fresh in the project folder, so put steps that belong together in one command or in a script file. Its home folder is emptied after every command; keep files in the project folder.'

/** The locked terminal (spec 067, ADR 0033 point 3). Left out on computers without a lock we trust. */
export const createTerminalPack = (terminal: Pick<Terminal, 'run'>): PackDefinition => ({
  manifest: terminalManifest,
  skill: SKILL,
  tools: [createTerminalRun(terminal)],
})

export const pack: PackDefinition = createTerminalPack({
  run: () => notImplemented('terminal'),
})
