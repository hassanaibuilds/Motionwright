import { createTerminal, terminalSupported } from '../../terminal'
import { createTerminalPack } from '../../tools/packs/terminal'
import type { PackDefinition } from '../../tools/types'
import type { HarnessDeps } from './types'

/** The locked terminal, only where its lock can be trusted (spec 067, D26). */
export function composeTerminal(deps: Pick<HarnessDeps, 'platform' | 'modules'>): {
  pack?: PackDefinition
  stop: () => Promise<void>
} {
  if (!terminalSupported(deps.platform ?? process.platform)) return { stop: async () => undefined }
  const terminal = createTerminal({
    programs: async () => ({
      node: process.execPath,
      ffmpeg: await deps.modules.pathOf('ffmpeg'),
      ffprobe: await deps.modules.pathOf('ffprobe'),
    }),
  })
  return { pack: createTerminalPack(terminal), stop: terminal.stop }
}
