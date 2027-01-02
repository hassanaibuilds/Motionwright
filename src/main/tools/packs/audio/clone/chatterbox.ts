import { existsSync } from 'node:fs'
import voiceEngine from '../../../../modules/manifests/voice-engine.json'
import type { ModuleManifest } from '@shared/modules'
import type { Run } from '../../../../claude/probe'
import { checkHealth } from '../../../../modules/health'
import { checkCloneRequest } from './check'
import { CloneError } from './port'
import type { CloneStatus, CloneVoicePort } from './port'
import type { EnginePaths } from './engine-paths'
import { runSidecar } from './chatterbox-run'

type Deps = {
  /** Python and weights of the installed voice-engine module, or undefined when it is not installed. */
  engine: () => Promise<EnginePaths | undefined>
  /** Absolute path of chatterbox.py. */
  script: string
  /** Runs the manifest health command. */
  run: Run
  /** Passed to the sidecar: `cuda`, `mps` or `cpu`. Automatic when absent. */
  device?: string
}

/** Chatterbox through the downloaded voice-engine program (ADR 0017): JSON in on stdin, JSON events out on stdout. */
export function createChatterbox(deps: Deps): CloneVoicePort {
  const usable = async (): Promise<EnginePaths | undefined> => {
    const paths = await deps.engine()
    return paths && existsSync(paths.python) && existsSync(paths.weightsDir) ? paths : undefined
  }
  // The check starts the whole engine: seconds every time, minutes the first time. A pass counts until the app
  // closes; a failure is asked again, so a repair counts at once.
  const checks = new Map<string, Promise<CloneStatus>>()
  const check = async (python: string): Promise<CloneStatus> => {
    const manifest = voiceEngine as ModuleManifest
    const health = await checkHealth(manifest, { file: python, args: [] }, deps.run)
    if (health.ok) return { installed: true, healthy: true }
    checks.delete(python)
    return { installed: true, healthy: false, reason: health.reason }
  }
  return {
    name: 'chatterbox',
    status: async () => {
      const paths = await usable()
      if (!paths) return { installed: false }
      const known = checks.get(paths.python) ?? check(paths.python)
      checks.set(paths.python, known)
      return known
    },
    speak: async (r) => {
      await checkCloneRequest(r)
      const paths = await usable()
      if (!paths)
        throw new CloneError(
          'EngineNotInstalled',
          'The voice engine is not installed. Install it on the Setup page.',
        )
      return runSidecar(deps, paths, r)
    },
  }
}
