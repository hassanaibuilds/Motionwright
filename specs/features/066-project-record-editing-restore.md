---
id: 066
title: Project record, file editing and restore points
status: in-progress # draft | approved | in-progress | done
---

## Goal

The agent edits the project's files itself, remembers the direction in those files, and the user can undo any turn.

Umbrella: 065. ADRs 0033, 0034. R&D Parts 7, 13, 14.

## User stories

- As a creator, I want the agent to change one line in a file, so that an edit does not rewrite my video.
- As a creator, I want "Go back", so that a bad turn costs nothing.
- As a creator, I want my direction and decisions kept, so that I never repeat them.

## Design

- **Project folder:** `<sessionDir>/work/` (already used by the video, image, logo and brand tools). The engine runs there. `session.json`, the chat log and restore points stay outside it.
- **Record:** `INDEX.md`, `DIRECTION.md`, `DECISIONS.md`, `FACTS.md`, `PLAN.md`, `LESSONS.md`, and `PROJECT.json` (`language`, `textDirection`, `finished[]`). Later slices add timeline, variants, feedback and history.
- **Editing:** built-in `Read, Edit, Write, Glob, Grep`; `Edit(./**)` only; no shell yet. Edits to video, audio, picture and font files, `renders/` and `.claude/` are denied.
- **Restore point:** before every turn, and before every "Go back". Stored in `<sessionDir>/restore/`. Holds the folder and the plan ticks. Leaves out render output and files over 50 MB.
- **UI:** under a turn, "Changed N files" with the list and **Go back** (confirm card); **Open project folder** in the chat header.
- **IPC:** `project:restore {sessionId, turnId}` → `{changed[]}`; `project:openFolder {sessionId}`. New chat block `changes`.
- **Logic:** new `src/main/project/` (record, restore, changes), wired in `harness/compose/`. Changes `engine/claude-cli/argv.ts`, `harness/prompt/`, `harness/turn/bearings.ts`.

## Acceptance criteria

Editing and limits

- [ ] The agent reads and edits a file in the project folder with its own file tools
- [ ] With the real `claude` CLI: reading or writing outside the folder (`session.json`, another chat, the home folder, a `../` path, a link leading out) is refused
- [ ] Editing a video, audio, picture or font file, or anything in `renders/`, is refused
- [ ] One writer: no second turn or "Go back" runs on a project while a turn or job of that chat is active

Record and memory

- [ ] A new chat gets the record files; `PROJECT.json` stores language `en` and text direction `ltr`, and accepts `ur` with `rtl`
- [ ] Every turn carries `DIRECTION.md` and `DECISIONS.md` in full. Over 12,000 characters they are still sent whole, and the agent is told to ask the user to shorten them
- [ ] The rules tell the agent to read the index first, update files before working on a new instruction, and search the chat instead of guessing; a search tool for this chat exists
- [ ] A turn that changes or removes an earlier entry in `DECISIONS.md` is shown to the user and told to the agent
- [ ] Memory wipe halfway (test 5): with a new engine session and no transcript, the agent names the same idea, decisions and next task, and repeats no finished work
- [ ] Long chat and app restart (test 6): the first idea and every decision are still sent
- [ ] An item listed as finished whose file does not exist is reported (test 7)

Restore

- [ ] After a bad edit, one "Go back" returns every text and asset file, including new and deleted ones, to how it was before that turn (test 8)
- [ ] "Go back" itself can be undone
- [ ] Rendered outputs, their versions and the chat history are kept
- [ ] The next turn tells the agent that files were put back, so it reads them again

Old chats and hand edits

- [ ] An old chat opens as before. On its next turn the record is created, seeded from its brief, notes and plan; its videos are unchanged
- [ ] An old chat gets the new rules (today its first system prompt, "no file access", is pinned for life)
- [ ] If the old engine session cannot be continued from the new folder, the chat carries on from its transcript without an error
- [ ] Files the user changed by hand are listed to the agent on the next turn, are in that turn's restore point, and are not overwritten unread

## Prior art (checked 2027-01-02)

| Candidate | Licence | Choice |
| --- | --- | --- |
| [isomorphic-git](https://github.com/isomorphic-git/isomorphic-git), 8.4k stars | MIT | **Use.** Pure JavaScript, works without git installed, keeps its data apart from the folder. New dependency |
| [simple-git](https://github.com/steveukx/git-js), 3.9k | MIT | No: needs git installed |
| [dugite](https://github.com/desktop/dugite), 528 | MIT, ships GPL git | No |
| [Cline](https://github.com/cline/cline), [Gemini CLI](https://github.com/google-gemini/gemini-cli) checkpoints | Apache-2.0 | Ideas: a separate "shadow" repository |
| [Claude Code file checkpointing](https://code.claude.com/docs/en/checkpointing) | part of the CLI | No: misses changes made by app tools and, later, scripts |

File limits use the CLI's own [permission rules](https://code.claude.com/docs/en/permissions).

## Not checked yet

- The permission rules are from the docs; task 1 proves them with the real CLI. If they do not hold, stop and come back to the owner.
- Windows path rules and links.
- How fast isomorphic-git is with many or large files.

## Out of scope

Terminal, browser, timeline, checks, reviewer, variants. Undoing only one older turn while keeping later ones. A file editor inside the app. Restoring deleted chats (the trash already does).

## Tasks

Each is one commit with tests; `pnpm check` passes after each.

- [x] 1. Real-CLI test of the file limits (`MW_REAL_CLAUDE`), then the new argv
- [x] 2. Project record: schemas, create, seed old chats, run the engine in the folder, refresh pinned rules
- [x] 3. Bearings from the record; chat search tool; replace `studio_update_brief` and `studio_note` with file edits (tombstones)
- [x] 4. Restore store: take, compare, restore
- [x] 5. Take a point each turn; `changes` block; hand-edit notice
- [x] 6. "Go back" and "Open project folder": IPC and UI
- [ ] 7. Finished-work and decisions checks
- [ ] 8. Memory wipe and restart scenarios; user guide, glossary, notices

## Decided with the owner (2027-01-02)

1. "Go back" returns to before a turn, so later turns' file changes are undone too.
2. `studio_update_brief` and `studio_note` are removed; `DIRECTION.md` and `DECISIONS.md` replace them.
3. Files over 50 MB are not in restore points.
