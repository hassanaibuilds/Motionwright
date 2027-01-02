import { PackManifest } from '@shared/tools/manifest'
import type { PackDefinition } from '../../types'
import { createAskQuestions } from './ask-questions'
import { liveStudioDeps } from './deps'
import type { StudioDeps } from './deps'
import { destinationPresets } from './destinations'
import { updatePlan } from './plan'
import { checkPlatformMetadata } from './platform-metadata'
import { createSearchChat } from './search-chat'
import { createShowPlan } from './show-plan'
import { STUDIO_SKILL } from './skill'
import { YOUTUBE_GUIDE } from './skill-youtube'

export const studioManifest = PackManifest.parse({
  id: 'studio',
  title: 'Studio',
  summary:
    'Clarifying questions, plan approval, search in this chat, destination presets and YouTube metadata checks.',
  tier: 'free',
  version: '1.0.0',
})

/** The studio pack (spec 052). Its first four tools are core: listed in every session from the start. */
export const createStudioPack = (deps: StudioDeps): PackDefinition => ({
  manifest: studioManifest,
  skill: [STUDIO_SKILL, YOUTUBE_GUIDE].join('\n\n'),
  tools: [
    createAskQuestions(deps),
    createShowPlan(deps),
    createSearchChat(deps),
    updatePlan,
    destinationPresets,
    checkPlatformMetadata,
  ],
})

export const pack: PackDefinition = createStudioPack(liveStudioDeps)
