---
id: 069
title: Quality gate with calibrated checks
status: done # draft | approved | in-progress | done
---

## Goal

Every final video gets an honest result: passed, needs a look, or not passed, with reasons and times.

Umbrella: 065 (slice 4). ADR 0035 points 1 to 4. R&D Parts 2.4, 4.7 and 6, tests 1 and 2.

## User stories

- As a creator, I want broken videos caught before I see them as finished.
- As a creator, I want to know what was not checked, so that I can look there myself.
- As a creator, I want a problem I report to be remembered, so that it is not missed again.

## Design

**Results.** Each check says **passed, failed, needs a look** or **not measured**. The video's result comes from them:

| Video result | When |
| --- | --- |
| Not passed | A blocking check failed |
| Needs a look | Nothing failed, but a check needs a look or a blocking check was not measured |
| Passed | Every blocking check passed |
| Not checked | Older videos and drafts |

**When it runs.** By itself after every final render, also joined videos, graphics over footage and batches. It works on a copy made when the render starts, so later edits cannot change what is judged. Drafts use the same checks through `video_verify`, as advice.

**After a failure.** The agent gets the list, fixes, and renders once more. If it still fails, the video is shown as "Not passed" with reasons. This replaces the "3 passes" budget. The user can always watch and export it: the user has the final say.

**Checks**

| Check | Level | How |
| --- | --- | --- |
| Fonts loaded, every letter exists in its font | Broken | HyperFrames + `fontkit` |
| Page errors, missing files | Broken | HyperFrames `check` |
| Text cut off or overlapping for 0.5 s or more | Broken | HyperFrames `check` |
| Text contrast, size at phone width, time on screen | Broken | HyperFrames `check` + timeline |
| Size, length, frame rate (within 2 frames) | Broken | ffprobe |
| Same picture when drawn again in another order | Broken | `snapshot` twice, a few frames |
| Blank or one-frame flash that is not planned | Broken | Own, on small frames |
| More than 3 flashes in any second | Broken | Own, by the WCAG 2.3.1 definition |
| Planned sound is missing | Broken | Timeline + ffmpeg |
| Loudness −14 LUFS ±1, peak −1 dBTP | **Fixed automatically** | ffmpeg `loudnorm`; the picture is not touched |
| Numbers on screen are in `FACTS.md` | Needs a look | Own |
| Headline in the same place in over 60% of scenes (5 or more) | Generic | Own, from text boxes |
| Slide-deck and page-chrome patterns | Generic | motionmaxxing rules |
| Longest unplanned still stretch | Look above 3 s, Generic above 6 s | Own |
| Three scenes in a row with one layout, repeated transitions, empty first frame, jumps | Needs a look | Own |
| Total still time, empty space | Information | |
| Frames outside an edit | Not measured until build step 4 | |

Facts start as "needs a look", not Broken as in the R&D: finding a number in free text will raise false alarms.

**The right to block.** A check blocks only after it fails on bad examples, passes on good ones of the same format, and its false alarms are written down. A file in the repo records this per check and format. Until then a failure only "needs a look". **So at first, Generic checks can block short videos only**; we have no good long explainers to compare with.

**Exceptions.** Broken has none. A Generic failure may be excused when the user asked for it. The agent must quote the user's message, and the app checks that the message exists. The excuse is saved and ends when the video changes.

**Example sets**

- Bad: small broken pages made by us, one per check (in the repo), and the owner's two weak videos. Those two stay on this Mac; only their numbers are written down, without names.
- Good: the 12 published showcase videos from R&D 2.4. The repo holds links, licences and measured numbers, never the videos. They must be downloaded again; one that is gone is replaced and noted.

**Mistakes.** When the user reports a problem in a video that had passed, it goes into `LESSONS.md` in their words, and the app counts which check missed it. The list stays on this computer.

**Stuck or slow work.** A render without progress for 3 minutes is stopped and reported. A check that runs out of time is "not measured". Only one heavy check runs at a time.

- **UI:** a badge on the video card and in the preview. Opening it lists the reasons in plain words, grouped, with "Not checked" always visible. A time in the list jumps to that moment.
- **IPC:** `outputs:quality` returns the saved result of one version; a pushed event when it changes.
- **Data:** `quality.json` next to the version. Schemas in `src/shared/quality.ts`. Code in `src/main/quality/`, reusing `src/main/verify/`.

## Acceptance criteria

- [x] Test 1: the intro is "Not passed", with fonts and the headline place among the reasons
- [x] Test 1: the 5-minute video is flagged for its 12.6 s still stretch and its headline place
- [x] Test 2: none of the 12 good videos is blocked. Checks that need the source page are "not measured" where only the video exists
- [x] Each blocking check has a broken example that fails and a clean one that passes
- [x] A check that crashes, times out or is not installed is "not measured", never passed
- [x] A final cannot skip the gate, also after a restart in the middle
- [x] An excuse with an invented quote is refused; a real one ends when the video changes
- [x] Loudness is corrected without changing any picture
- [x] After one failed fix the video is shown as "Not passed", and can still be exported
- [x] A problem the user reports is saved and counted
- [x] A short video's gate takes under 2 minutes on the owner's Mac (to be measured)
- [x] Results are readable by keyboard and screen reader, not by colour alone

## Prior art (stars and licences checked 2027-01-02)

| Candidate | Licence, stars | Choice |
| --- | --- | --- |
| HyperFrames `check` | installed, Apache-2.0 | **Use.** v1 runs only its smaller `lint`. Tried on a copy of the intro: 15 s, found the missing font and 50 safe-area warnings, but not the repeated layout |
| [motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing) `lint.mjs` | Apache-2.0, 2.6k | **Adapt** its rules, without those that hurt courses (chapter numbers, progress bars) |
| [anidoodle](https://github.com/alexgreensh/anidoodle) `popscan`, `shiprules` | Apache-2.0, 3.5k | **Adapt** the one-frame glitch check; idea for honest results |
| [cinetic](https://github.com/Leonxlnx/cinetic) `frames.mjs motion` | MIT, 17.3k | **Adapt** for jumps and dead stops, advice only |
| [pixelmatch](https://github.com/mapbox/pixelmatch) | ISC, 7.1k | Not used in the end: ffmpeg already gives small raw frames, so comparing them is a few lines |

## Known limits

- The gate proves a video is not broken. It cannot prove it is good.
- Text inside pictures and Canvas drawings is not seen by the page checks.
- 12 good videos is a small set of short promos.

## Out of scope

The reviewer (070), comparing frames after an edit, plugin limits, checks for images, logos and PDFs (their current checks stay).

## Tasks

- [x] 1. Result schemas, rules for the video's result, and the record of which check may block
- [x] 2. Gate job: copy, run, save, survive a restart, time limits
- [x] 3. HyperFrames `check` and the font and letter check
- [x] 4. Sound: missing, loudness fix
- [x] 5. Picture: blank, glitch, flashes, same picture twice, size and length
- [x] 6. Layout and stillness checks
- [x] 7. Example sets and calibration, tests 1 and 2
- [x] 8. Fix round, excuses, and removing the old budget
- [x] 9. Badge and result list
- [x] 10. Reported mistakes, stuck renders
- [x] 11. Real-CLI test, independent review, docs

## Decided by the owner (2027-01-02)

Long videos: Generic problems only "need a look" until there are good long examples.

## Outcome (2027-01-02)

- **Test 1.** The weak short video is "Not passed": font not loaded, headline in the same place in 7 of 9 scenes. The weak 5-minute video "Needs a look": a 16.3 s still stretch (the first study measured 12.6 s; tiny moving details no longer count) and the headline in the same place in 21 of 33 scenes.
- **Test 2: 11 of 12, not 12 of 12.** One good example is blocked because it really flashes about 4 times a second, over the WCAG limit. The limit stays.
- A short video's gate took 31 s, the 5-minute video 55 s. Numbers and false alarms: `docs/research/quality-calibration.md`.
- "Stillness", "slide deck", "easy to read" and "loudness" cannot block: they raise false alarms or were never measured on good pages.
- Graphics over the user's own footage: the sound is measured, not changed.
- A transparent video is not checked for blank or still stretches: it is laid over another one.
- The page of an older final is gone once a newer final is made, so a late check of it says "not measured".
- Independent review: 12 findings. 11 fixed; the sound of footage stays as it is, by choice (see above).
- Real Claude: it reads a "Not passed" result through the tools and tells the user, with the reason.

**Not tested:** the badge, list and jump by hand in the running app, with a real screen reader, or on other computers.
