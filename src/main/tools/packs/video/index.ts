import type { PackDefinition } from '../../types'
import type { CreativeHost } from '../../../verify/host'
import { unwiredHost } from '../../../verify/host'
import { createVideoBatchRunner } from './batch-runner'
import { videoBatchTool } from './batch-tool'
import { videoPackManifest } from './manifest'
import { createVideoBrollRunner } from './broll-runner'
import { videoBrollTool, videoTranscribeTool } from './broll-tool'
import { createVideoTranscribeRunner } from './broll-transcribe'
import type { Transcriber } from '../audio/ports'
import { createVideoJoinRunner } from './join-runner'
import { createRecheckRunner } from '../../../quality/recheck'
import { videoExcuseTool, videoReportProblemTool, videoSkipReviewTool } from './quality-tools'
import type { UserTexts } from './quality-tools'
import { videoJoinTool } from './join-tool'
import { videoLookTool } from './look'
import { createVideoRenderRunner } from './runner'
import { VIDEO_SKILL } from './skill'
import {
  videoRenderDraftTool,
  videoRenderFinalTool,
  videoVerifyTool,
  videoWriteTool,
} from './tools'

/** Video pack (spec 051): HyperFrames motion graphics. `host` gives the process runner. */
export const createVideoPack = (
  host: CreativeHost,
  /** Whisper from the speech module (spec 061 S6); undefined result = not installed. */
  transcriber: () => Promise<Transcriber | undefined> = async () => undefined,
  /** What the user wrote, to check a quote (spec 069). */
  userTexts: UserTexts = async () => [],
): PackDefinition => ({
  manifest: videoPackManifest,
  skill: VIDEO_SKILL,
  tools: [
    videoWriteTool,
    videoRenderDraftTool,
    videoRenderFinalTool,
    videoLookTool(host),
    videoVerifyTool(host),
    videoJoinTool,
    videoTranscribeTool,
    videoBrollTool,
    videoBatchTool,
    videoExcuseTool(userTexts),
    videoReportProblemTool(userTexts),
    videoSkipReviewTool(userTexts),
  ],
  runners: [
    createVideoRenderRunner(host),
    createVideoJoinRunner(host),
    createVideoBrollRunner(host),
    createVideoTranscribeRunner(host, transcriber),
    createVideoBatchRunner(host),
    createRecheckRunner(host),
  ],
})

export const pack: PackDefinition = createVideoPack(unwiredHost)
