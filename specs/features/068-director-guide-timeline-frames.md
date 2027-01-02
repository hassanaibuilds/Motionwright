---
id: 068
title: Director guide, timeline file and frames by event
status: done # draft | approved | in-progress | done
---

## Goal

The agent directs instead of following a recipe, ties its pictures to the spoken words, and looks at the moments that matter.

Umbrella: 065 (slice 3). R&D Parts 4.1 to 4.6, 5.1 and test 10.

## User stories

- As a creator, I want each video to get its own idea and structure, so that my videos do not all look alike.
- As a creator, I want to record the voice again without the pictures losing the words.
- As a creator, I want the agent to check the moments where something happens, so that it finds its own mistakes.

## Today

- The video guide is a numbered workflow that starts with "find a recipe" for every video (`packs/video/skill.ts`).
- Times are typed into the page by hand. A new voice means retiming everything.
- The agent sees 6 evenly spaced frames, 320 px wide (`verify/contact-sheet.ts`).

## Design

**1. Director guide.** The text of R&D 5.1, always loaded, in its own file next to the safety rules, which stay.

- The video guide keeps technical facts (canvas, clips, libraries) and loses its fixed order. Recipes become optional help.
- Questions: only what changes the video, a few at a time, best option first. Choices made without asking go under "Assumed" in `DIRECTION.md`.
- The guide mentions the gate and the reviewer only when slices 4 and 5 are built.

**2. Timeline file.** One `TIMELINE.json` per video, in that video's folder. Times are film times, also when a long video is made in parts.

| Part | Holds |
| --- | --- |
| `voice` | The voiceover version in use, or none |
| `scenes` | Id, start, end, what the scene is for |
| `events` | Id, scene, kind (reveal, action, transition, sound, pause), and when |

- "When" is a **phrase** from the voice (with "which one" if it is said more than once, start or end, and an offset) or a number of seconds.
- The app works out the seconds from the voice's word times. The result goes into a small file the page reads, so scenes and animations use event names, not typed numbers.
- A missing phrase, or a repeated one without "which one", is an error that names the words. It is never guessed.
- The app works the times out again before every render and stops the render on an error.
- When word times are only estimated (no transcriber installed), the result says "estimated".
- Captions stay built from the same word times. A planned pause is an event with a reason, so slice 4 does not call it a fault.

**3. Frames by event.** A new tool, `video_look`, in the video pack (not a core tool: all 12 places are taken).

- Moments: 0.3 s after each reveal, before, during and after each transition, around each action, and the first and last frame.
- Views: overview sheet, phone size (360 px wide), a strip across one move, or one full-size frame.
- It works on the page **before** any render, or on a rendered video.
- A sheet holds at most 24 frames. If moments are left out, it says how many and which.
- `video_verify` uses the same moments. Without a timeline it falls back to even spacing and says so.

**4. Variety memory.** `HISTORY.md` joins the project record: opening, structure, main shot, camera, sound and ending of each finished video. At the start of a new video the agent also gets those lines from the last 5 videos on this computer.

**5. Fonts.** Fonts a video uses are copied into its folder with their licence, so a project never depends on the computer's fonts. The check for missing letters is in slice 4.

- **UI:** the sheet appears in the chat as verify frames do today, with a label per frame ("0:12.3 headline appears"). No new screen.
- **IPC:** none.
- **Data:** schema in `src/shared/timeline.ts`. Code in `src/main/timeline/` and `src/main/verify/moments.ts`.

## Acceptance criteria

Guide

- [x] The guide is in the system prompt of every chat, byte-identical between chats
- [x] No text tells the agent to look for a recipe before every video
- [x] With the real CLI, a short brief gives a `DIRECTION.md` with the idea and the assumed choices

Timeline (test 10)

- [x] After the voice is recorded again at another speed, every phrase event lands within 0.1 s of its word, with no change to the page
- [x] A missing phrase and an unclear repeated phrase each stop the render, with a message that names them
- [x] A video without a voice works with seconds only
- [x] A video made in parts has the right times in every part
- [x] An old video without a timeline still opens, renders and verifies

Frames

- [x] For a test page with known events, the sheet shows exactly those moments, with the right labels
- [x] Frames can be seen before a render
- [x] Left-out moments are named

Variety and fonts

- [x] A finished video adds its line to `HISTORY.md`; a new chat receives the last 5 (the app part is tested; writing the line is an instruction to the agent, not yet seen in a full real project)
- [x] A font used by a video is in its folder with its licence

## Prior art (stars and licences checked 2027-01-02)

| Candidate | Licence, stars | Choice |
| --- | --- | --- |
| [agent-video-toolkit](https://github.com/digitalsamba/agent-video-toolkit) `cues.ts` | MIT, 3.2k | **Adapt** its phrase matching (no dependencies). Change: it silently takes the first of repeated phrases; ours is an error |
| HyperFrames `snapshot --at` | installed, Apache-2.0 | **Use.** Tried on a copy of the intro: 3 frames in 8 s, no render needed |
| [motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing) guides | Apache-2.0, 2.6k | Ideas for the guide, in our own words |
| [cinetic](https://github.com/Leonxlnx/cinetic) guide | MIT, 17.3k | Ideas only; its taste stays out of the core |
| video-director, 639 | MIT | Ideas only (ADR 0036) |

## Risks

- **To prove first (task 1):** the renderer may read clip times from the page before any script runs. If so, the app writes the worked-out times into the clip tags itself.
- The guide may be too long or too strict. Slice 7 tests it with and without parts of it.

## Out of scope

Blocking a video (069), the reviewer (070), variants, proof that other frames are unchanged, right-to-left layout rules.

## Tasks

- [x] 1. Small experiment: worked-out times reach clips and animations in a real render
- [x] 2. Timeline schema and phrase matching
- [x] 3. Working out the times before a render, also for parts
- [x] 4. Choosing moments from the timeline
- [x] 5. `video_look`, and the same moments in `video_verify`
- [x] 6. Director guide, shorter video guide, better questions
- [x] 7. `HISTORY.md` and the last 5 videos
- [x] 8. Fonts and licences in the video folder
- [x] 9. Real-CLI test with a new voice, independent review, docs

## Outcome (2027-01-02)

- The renderer reads clip times before scripts run, so the app writes them into the page (`data-scene`) and into `timeline.js`.
- Real render with two voices: the picture changes with the spoken word. Real Claude: a short brief gave a `DIRECTION.md` with an idea and assumed choices.
- The independent review found 8 problems (joined films, batches, voice for parts, estimated times, silent gaps); all are fixed.
- Not tested: a whole project by hand in the running app.

## Open questions

None for the owner. Approving this spec approves the guide text in R&D 5.1.
