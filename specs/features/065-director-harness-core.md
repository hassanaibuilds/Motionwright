---
id: 065
title: Director harness core (umbrella for build step 1)
status: in-progress # draft | approved | in-progress | done
---

## Goal

A director agent edits project files directly, proves its work, and delivers videos the owner prefers over today's.

Source of truth: `docs/research/director-harness-rnd.md` (Parts 3 to 7, 13 to 16). Decisions: ADRs 0033 to 0036. Keep v1's layout and design; rebuild the core logic.

## Rules for every slice

- Harness, not pipeline. Inside the app the director chooses its own steps. Only what the R&D marks **Enforced** is forced.
- Fixed: edit only inside the project folder; every final video goes through the gate; the user has the final say.
- One slice = one spec, approved before code. Tests first. Each slice is usable on its own.
- Keep from v1: queue, resume, pause, usage-limit handling, voices, brand kits, memory, research, library.

## Slices, in order

| #   | Slice (spec)                                                                            | The owner can see                                                 | Tests (R&D Part 16) |
| --- | --------------------------------------------------------------------------------------- | ----------------------------------------------------------------- | ------------------- |
| 1   | Project record, file editing, restore points (**066**)                                  | The agent edits files; "Go back" undoes a turn                    | 5, 6, 7, 8          |
| 2   | Locked terminal, macOS then a Windows test (**067**)                                    | A script runs; an escape attempt is blocked                       | 12                  |
| 3   | Director guide, timeline file, frames chosen by event (**068**)                         | The agent shows the right moments of its own video                | 10                  |
| 4   | Good and bad example sets, calibrated checks, quality gate, mistake recording (**069**) | A video is passed, failed, needs a look or not measured           | 1, 2                |
| 5   | Independent reviewer and one fix round (**070**)                                        | A review with times and reasons; "Not passed" when it still fails | 1                   |
| 6   | Browser for research, with limits inside the tool (**071**)                             | The agent reads a web page; a trick page changes nothing          | 11                  |
| 7   | Remake the intro (**072**)                                                              | Old and new compared without knowing which is which               | 3, 4, 14            |

Test 9 (frames outside an edit are identical) belongs to build step 4, and test 13 (plugins) to step 3. The gate check for test 9 is listed as "not measured" until then.

Slice 6 is new compared with the suggested list: Part 15 puts browser access in step 1, and it needs its own safety tests.

## Gaps from Part 14, and where they land

| Gap                                                                                     | Slice                  |
| --------------------------------------------------------------------------------------- | ---------------------- |
| Undo, edits by hand, old chats, language stored                                         | 1                      |
| One writer per project folder (the reviewer reads only)                                 | 1, 5                   |
| Terminal as a way to be tricked; Windows                                                | 2                      |
| Right-to-left and non-Latin fonts: glyph check, fonts inside the project, licence saved | 3, 4                   |
| Flashing limit, contrast, captions; calibrated limits                                   | 4                      |
| References per type of video, a long explainer among them                               | plugins (build step 3) |
| Usage estimate and limit per job; reviewer sharing the director's blind spots           | 5                      |
| Stuck or slow renders                                                                   | 4                      |
| Better questions (ask only what changes the video, say what was assumed)                | 3                      |
| Music rights, disk space                                                                | build steps 2 and 7    |

## Acceptance criteria (build step 1 is done when all pass)

- [x] Both known bad videos are flagged for the right reasons (test 1): 069, 070
- [ ] The gate does not block the good set (test 2): 11 of 12; the twelfth really flashes 4 times a second
- [ ] The remade intro passes both levels and the owner prefers it blind (test 3)
- [ ] The owner's short prompts give results at least as good as in Claude Code (test 4)
- [x] A memory wipe, a long chat and a restart keep idea and decisions (tests 5, 6): 066
- [x] A false "finished" file is noticed (test 7); one action undoes a bad edit (test 8): 066
- [x] Visuals still match the words after a voice re-record (test 10): 068
- [x] A trick web page does nothing (test 11): 071
- [x] Terminal escapes are blocked on macOS and Windows, or Windows ships without a terminal (test 12, D26)
- [ ] With and without the Cinetic and Motionmaxxing ideas: only what clearly helps is kept (test 14)

## Out of scope

Web demos, plugins and gallery, variants, long videos, playlists, images, learning loop (build steps 2 to 8). Publishing and a marketplace.

## Decided by the owner (2027-01-02)

- This is the core: a harness that makes motion-graphics videos, always led by the director. No work on one specific type of video now.
- Each type of video gets its own plugin (or skill) later. Admired videos are references for those plugins, so none are needed for the core.

## Needed from the owner

- The Claude Code prompts and results from the same repos (before slice 7).
- Comments on the demo screen sketch (before build step 2).
