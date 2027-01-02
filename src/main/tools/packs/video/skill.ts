import { VIDEO_TARGETS } from '@shared/design-targets'

const pct = (n: number): string => `${Math.round(n * 100)}%`
const targets = Object.values(VIDEO_TARGETS)
  .map(
    (t) =>
      `- ${t.id}: ${t.canvas.width}x${t.canvas.height}, ${t.fps} fps, max ${t.maxSeconds} s, safe area top ${pct(t.safe.top)} bottom ${pct(t.safe.bottom)} sides ${pct(t.safe.left)}`,
  )
  .join('\n')

/** Internal guidance returned with the pack's first tool load (ADR 0021). */
export const VIDEO_SKILL = `Motion-graphics video with HyperFrames (HTML + CSS + GSAP rendered to MP4).

Facts, not an order to follow
- video_write puts the page in one work folder (a name like launch-video). Edits: change only the files that change.
- video_render_draft and video_render_final start a job: end your turn, you resume when it finishes. Final only after the user approved the draft, with the same outputId.
- video_look shows frames: of the page before any render, or of a rendered video. Use it early and often; it is much cheaper than a render.
- video_verify checks a render. Fix every error before the final. The final is checked by itself, then reviewed by a second agent (about 30,000 tokens of the user's plan). Before a batch of finals or a film over 90 s, say how many reviews it takes: one per video, one more when something must be fixed.
- motion_recipes_find has patterns for special effects and chart types. Optional: the idea comes first.

TIMELINE.json (in the video's folder, film seconds; the app works the times out before every render)
{ "scenes": [{ "id": "open", "start": 0, "purpose": "..." }, { "id": "proof", "start": { "phrase": "here is how" } }],
  "events": [{ "id": "title-in", "scene": "open", "kind": "reveal", "at": { "phrase": "three hours", "nth": 1, "edge": "start", "offset": -0.1 } },
             { "id": "hold", "scene": "proof", "kind": "pause", "at": 9, "until": 10.5, "note": "time to read the number" }] }
- kind: reveal, action, transition, sound, pause. at is seconds or a phrase of the voice, as spoken; nth only when it is said more than once. seconds = film length, left out = length of the voice.
- In the page: data-scene="open" on a scene's clip, then the app fills its data-start and data-duration and the root's length. Load <script src="timeline.js"></script> before your own script and place moves with at("title-in"), scene("proof").start, moment("hold").until, filmSeconds. Never type a time that belongs to a spoken word. A new voice then needs no change to the page.
- Write an event for everything that must be seen or heard: video_look and video_verify show those moments.
- voice: { "outputId": "..." } names the voiceover. Needed when video_write gets no audio (films made in parts); without versionId the newest recording counts.
- Made in parts: one TIMELINE.json for the film with voice and parts [{ "segment": 1, "start": 0, "end": { "phrase": "..." } }]; they follow each other without gaps, and each segment's page gets its own times.

Targets
${targets}
Keep all text, captions and logos inside the safe area. The platform's own buttons cover the rest.

Composition contract (the renderer refuses anything else)
- index.html root: <div id="root" data-composition-id="main" data-start="0" data-duration="SECONDS" data-width="W" data-height="H">.
- html, body exactly W x H, margin 0, overflow hidden, solid background (the only exception is a transparent render: see Transparent output).
- Every timed element: class="clip" data-start data-duration data-track-index. Clips must end inside the root duration.
- One paused GSAP timeline: const tl = gsap.timeline({ paused: true }); ...; window.__timelines["main"] = tl; tl.seek(0).
- GSAP only from https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js. No other remote files. Images only from files placed in the work folder (assets/).
- Libraries: video_write libs (three, lottie, d3, animejs) places pinned scripts; load <script src="libs/three.js"></script> before your own script. Globals: window.THREE, window.lottie (autoplay false), window.d3 (draw only), window.anime. Canvas/WebGL frames depend only on the seek time (window.__hfThreeTime / hf-seek event), never Date.now or unseeded Math.random. Never write libs/ files; no CDN URL. Brand fonts via @font-face from placed font files, else system fonts.

Reading and design
- Text stays long enough to read: about 3 words per second plus 1 s, never under 1.5 s. Headline at least 6% of the canvas height, at most two font families.
- With a voiceover, tie events to spoken phrases in TIMELINE.json.
- Contrast: text 4.5:1 against what is behind it (3:1 for very large text). Add a scrim over photos.
- No emoji as icons, no lorem ipsum.
- With a brand kit applied: only its palette colours (black and white allowed) and its heading/body fonts. Verify fails anything else.

Transparent output (lower thirds, overlays, stingers)
- alpha: true on video_render_draft / video_render_final gives WebM with alpha (alphaFormat "prores" gives a ProRes 4444 .mov for editors, not previewable in the app). Use the same setting for draft and final.
- Only then leave html, body and the root without a background: the transparent area must be genuinely empty (no full-frame scrims or gradients). video_verify fails a transparent render whose page has a background.

Long videos (longer than the target's max, up to 30 min): build in segments
1. audio_voiceover for the whole script first (made in parts); end your turn and read the sentence times.
2. Plan one segment per scene group from those times, each within the target's max seconds and starting where the previous ended; one plan step per segment (studio_update_plan).
3. video_write each segment (segment 1, 2, 3 ...; same name and target), then video_render_draft or final once per segment.
4. video_verify every segment render before moving on.
5. video_join with the segment count, the voiceover as audio and stage final (a missing segment render is named in the error).
6. video_verify the joined video, then show the user.

B-roll over footage (the user's talking-head recording)
video_transcribe the upload (end your turn, read the lines with seconds), video_write graphics as long as the footage and video_render_final them, then video_broll with source, overlay and placements. The original sound is kept.

Batch (one template, many videos)
Write ONE template whose index.html has <script src="row.js"></script> before your own script and reads window.__ROW (row.headline ...). video_batch with rows or csv (max 50), draft first: all videos are versions of ONE output; failed rows are listed by label, finished rows are skipped on a re-run.

Errors
- A refused write names the bad path: fix it and resend. A failed render returns the renderer's message: fix the files, render again. Do not explain technical errors to the user.`
