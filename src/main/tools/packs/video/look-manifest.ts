import { ToolManifest } from '@shared/tools/manifest'

export const videoLook = ToolManifest.parse({
  name: 'video_look',
  pack: 'video',
  version: '1.0.0',
  label: 'Looking at the video',
  summary:
    'See frames of a video at the moments that matter, before or after a render: an overview, phone size, one move or one frame.',
  description:
    'Draws frames of work folder `name` and returns them as one picture you look at. Without `at` the app picks the moments from TIMELINE.json: just after each reveal, around each transition and action, each scene, the first and the last frame; what does not fit is named. It draws from the page, so no render is needed; pass `rendered` to look at a rendered video. Use it to try the hardest moment first.',
  keywords: [
    'look',
    'see',
    'frames',
    'moments',
    'preview',
    'still',
    'screenshot',
    'scene',
    'check',
  ],
  examples: [
    'look at the moment the headline appears',
    'show me what scene 2 looks like without rendering',
    'can you read it at phone size?',
  ],
  core: false,
  risk: 'local',
  requires: [
    { kind: 'module', id: 'hyperframes' },
    { kind: 'module', id: 'browser' },
    { kind: 'module', id: 'ffmpeg' },
    { kind: 'module', id: 'ffprobe' },
  ],
})
