---
id: 072
title: Remake the intro (proof of the core)
status: in-progress # draft | approved | in-progress | done
---

## Goal

Find out honestly whether the new core makes better videos than the old one.

Umbrella: 065 (slice 7, closes build step 1). R&D Part 16, tests 3, 4 and 14.

This is a test of the core, not work on one type of video. Nothing may be added to the app that only helps this intro.

## User stories

- As the owner, I want to compare old and new without knowing which is which, so that my choice is fair.
- As the owner, I want to know which ideas in the guide really help, so that the core stays small.

## Design

**1. A fair remake (test 3)**

- Input: the owner's own words from the original chat, the same files and the same brand. Nothing else. Questions from the agent are answered only from those words.
- The app makes the video as a user would get it. Nobody edits the project by hand.
- At most 3 tries. All are kept and reported, also the bad ones. The one the app itself rates best goes to the owner.
- If something in the app is broken, it is fixed in general, with a test, and the tries start again. This is written down.

**2. Blind comparison**

- A small developer script, `pnpm compare:blind`, makes a local page with "A" and "B" in random order. The key is in a separate file that is opened after the choice.
- Both are made equal first, or the answer is obvious: the old intro was a 15 fps draft, so it is rendered again from a copy of its source at the final quality. Same size, frame rate and loudness, no file details.
- The owner picks A, B or no difference, and says why in a sentence.

**3. Which ideas help (test 14)**

- Two versions of the guide: the full one, and one without the lines that came from Cinetic and Motionmaxxing.
- 3 short briefs from different subjects, one video per brief and guide: 6 videos.
- The reviewer and the owner compare each pair blind. Lines that do not clearly help are removed. 3 pairs show a direction, not proof, and the report says so.

**4. The owner's short prompts (test 4)**

- The same prompts as in Claude Code, compared blind with those results. This waits for the owner's prompts and videos. Until then the 3 briefs above are used and test 4 stays open.

**Where things are kept.** Videos, the brief and the owner's words stay outside the repo, because it is public. The repo gets a report with numbers and choices, without personal details.

- **UI, IPC, data:** no change to the app.
- **Code:** `scripts/compare-blind/`.

## Acceptance criteria

- [ ] Test 3: the new intro is "Passed" by the gate and the reviewer
- [ ] Test 3: the owner prefers it in the blind comparison
- [x] The page, file names and file details do not give away which is which
- [ ] Test 14: each pair is compared, and every guide line kept or removed has its reason
- [ ] Test 4: done with the owner's prompts, or listed as open
- [ ] The report names all tries, the time and tokens used, what was not checked, and where the owner and the reviewer disagreed
- [ ] Every line in the acceptance list of 065 is ticked or named as open

**If the owner prefers the old one,** the slice is not done. The reasons are written down, the cause is fixed in general, and the test runs again. We do not argue with the result.

## Prior art (stars and licences checked 2027-01-02)

| Candidate                                                         | Licence, stars | Choice                                                  |
| ----------------------------------------------------------------- | -------------- | ------------------------------------------------------- |
| [cinetic](https://github.com/Leonxlnx/cinetic) `evals/evals.json` | MIT, 17.3k     | **Use** 3 of its 7 briefs, with credit                  |
| HyperFrames `compare`, `diff`                                     | installed      | No: they compare pictures, not which video is preferred |

The blind page itself is a few lines of our own.

## Cost

About 9 videos with their reviews: up to 3 tries and 6 guide tests. This uses the owner's Claude plan, so it starts only after a go-ahead, and can be spread over days.

## Out of scope

New abilities, plugins, long videos, tuning for this intro.

## Tasks

- [x] 1. Blind comparison script
- [x] 2. Collect the brief and render the old intro again from a copy
- [ ] 3. The remake, up to 3 tries
- [ ] 4. The owner's blind choice
- [ ] 5. Guide with and without, 6 videos
- [ ] 6. Report, guide clean-up, closing 065

## State (2027-01-02)

Prepared, no video made yet. `pnpm compare:blind <film> <film> --out <folder>` works. The brief is collected and the old intro is rendered again at 30 fps from a copy; both are kept outside the repo. Everything else waits for the points below.

## Needed from the owner

- About 15 minutes for the blind choices.
- The Claude Code prompts and results (test 4).
- A go-ahead for the usage above.
