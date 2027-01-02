import { randomUUID } from 'node:crypto'
import type { PackDefinition } from '../../tools/types'
import { createAudioPack } from '../../tools/packs/audio'
import { createLiveAudio } from '../../tools/packs/audio/live'
import { createBrandPack } from '../../tools/packs/brand-kit'
import type { BrandPorts } from '../../tools/packs/brand-kit'
import { brandVoice } from '../../tools/packs/brand-kit/store'
import { createImageDesignPack } from '../../tools/packs/image-design'
import { pack as jobs } from '../../tools/packs/jobs'
import { createLogoPack } from '../../tools/packs/logo'
import { createMemoryPack } from '../../tools/packs/memory'
import { pack as motion } from '../../tools/packs/motion'
import { createResearchPack } from '../../tools/packs/research'
import { createLiveResearch } from '../../tools/packs/research/live'
import { createStudioPack } from '../../tools/packs/studio'
import type { OpenCard } from '../../tools/packs/studio/deps'
import { createClaudeReviewer } from '../../review/claude-reviewer'
import { createVideoPack } from '../../tools/packs/video'
import { modelFor } from '../../claude/models'
import type { ClaudeJob } from '../../claude/models'
import { childEnv } from '../../claude/probe'
import type { ChatLog } from '../ports'
import { blockLines } from '../turn/transcript-lines'
import type { Core } from './core'
import type { MemoryParts } from './memory'
import type { HarnessDeps } from './types'

/** The newest questions or plan card that still waits for the user. */
const openCardOf =
  (chat: Pick<ChatLog, 'read'>) =>
  async (sessionId: string): Promise<OpenCard | undefined> => {
    const { blocks } = await chat.read(sessionId)
    const card = blocks.findLast((b) => b.type === 'questions' || b.type === 'plan')
    if (card?.type === 'questions') return card.answers ? undefined : 'questions'
    if (card?.type === 'plan') return card.decision ? undefined : 'plan'
    return undefined
  }

/**
 * The default packs in `DEFAULT_PACK_IDS` order, built from their ports. Studio, creative and brand
 * packs are wired for real, and so are the audio engines (Chatterbox voices, Whisper, synth music from the installed
 * modules) and the research searcher (the user's `claude`) and page reader (guarded Node http).
 */
export function composePacks(
  deps: HarnessDeps,
  core: Core,
  memory: Pick<MemoryParts, 'store' | 'mode' | 'notices'>,
  app: PackDefinition,
  brandPorts: BrandPorts,
  /** Absent where the terminal does not exist (spec 067). */
  terminal?: PackDefinition,
): { packs: PackDefinition[]; stop: () => Promise<void> } {
  const userTexts = async (sessionId: string): Promise<string[]> => {
    const { blocks } = await core.chat.read(sessionId)
    return blocks.flatMap((b) => (b.type === 'text' && b.role === 'user' ? [b.text] : []))
  }
  const claudePath = async (): Promise<string | undefined> => {
    const status = await deps.engineSetup.getStatus()
    return status.state === 'ready' ? status.path : undefined
  }
  const model = (job: ClaudeJob) => () => modelFor(deps.settings.current().claudeUse, job)
  const reviewer = createClaudeReviewer({
    claudePath,
    env: () => childEnv(),
    model: model('review'),
  })
  const host = { ...deps.host, review: deps.host.review ?? { reviewer, userTexts } }
  const studio = createStudioPack({
    openCard: openCardOf(core.chat),
    chatLines: async (id) => (await core.chat.read(id)).blocks.flatMap(blockLines),
    newId: deps.newId ?? randomUUID,
    now: deps.now ?? Date.now,
  })
  const liveAudio = createLiveAudio({
    modulePath: deps.modules.pathOf,
    root: deps.root,
    dataDir: deps.dataDir,
  })
  const fakeAudio = deps.packPorts?.audio
  const audio = fakeAudio
    ? createAudioPack(fakeAudio.tools, fakeAudio.runners)
    : createAudioPack(
        { ...liveAudio.tools, brandVoice: brandVoice(deps.dataDir) },
        liveAudio.runners,
      )
  const liveResearch = createLiveResearch({
    claudePath,
    env: () => childEnv(),
    model: model('search'),
    appVersion: deps.appVersion,
  })
  const research = createResearchPack({
    ...liveResearch,
    ...deps.packPorts?.research,
    isEnabled: async () => deps.settings.current().researchEnabled,
    userTexts,
  })
  const packs = [
    studio,
    jobs,
    createVideoPack(host, (fakeAudio ?? liveAudio).runners.transcriber, userTexts),
    createImageDesignPack(host),
    createLogoPack(host),
    createBrandPack(brandPorts),
    audio,
    research,
    createMemoryPack({
      store: memory.store,
      mode: memory.mode,
      chatBlocks: async (sessionId) => (await core.chat.read(sessionId)).blocks,
      announce: (ctx, event) => memory.notices.announce(ctx.session.id, event),
    }),
    motion,
    ...(terminal ? [terminal] : []),
    app,
    ...(deps.extraPacks ?? []),
  ]
  return { packs, stop: () => liveResearch.browser.stop() }
}
