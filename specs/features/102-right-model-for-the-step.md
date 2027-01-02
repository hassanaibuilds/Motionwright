---
id: 102
title: The right model for each step
status: done # draft | approved | in-progress | done
---

## Goal

A creator on a small Claude plan gets more done: simple work runs on a small model, creative work stays on the strongest one.

Asked for by the owner on 2027-01-02: use a lower model when a task needs no thinking, and Opus 5.6 when it does, without losing quality. ADR 0038.

## User stories

- As a creator on the Pro plan, I want "cancel that render" to cost almost nothing, so that my plan is left for the video.
- As a creator, I want the film itself made by the strongest model.
- As a creator with very little usage left, I want one switch that uses about half.

## Acceptance criteria

- [x] Every call to Claude names its model. Until now none did, so all of them used the account's default (Opus 5.6 on every plan).
- [x] Settings has "Claude usage": Balanced (default), Save the most, Your account's model.
- [x] Balanced: Opus directs, Sonnet reviews, Haiku searches the web, sorts messages and does chores.
- [x] When a model is not available for the account, the next one answers; the work does not stop.
- [x] A chore is done by a helper on Haiku with a small memory of its own. The helper cannot write, edit, render or design: it does not have those tools.
- [x] When the helper meets anything else it hands the message over, and the director answers as always.
- [x] The director knows what the helper did, and its own memory and cache are left alone.
- [x] First messages, pictures, mentions, long messages, answers to a question or plan, interrupts, retries and job results always go to the director.
- [x] Parts of the bearings that did not change since the director's last turn are named, not sent again.
- [x] Measured with the real Claude, before and after.
- [x] Settings has "Effort": Low, Medium (default), High, Extra high (asked for by the owner on 2027-01-02). It counts for the director from the next message, with every "Claude usage" choice. The reviewer and the helpers keep the level they were measured with.

## Measured

The same chat of 11 messages with the real Claude (5 creative, 6 chores), **one run each**, at API prices. Each run passed the same memory test at the end.

| Setting                          | Price            | Time  | The 6 chores |
| -------------------------------- | ---------------- | ----- | ------------ |
| Your account's model (as before) | $1.35            | 261 s | $0.432       |
| Balanced                         | $0.78 (42% less) | 207 s | $0.008       |
| Save the most                    | $0.34 (75% less) | 116 s | $0.007       |

- Of the $0.56 that Balanced saved, $0.42 came from the chores. The rest is mostly chance: Opus wrote a little less that time.
- More than half the messages in this chat are chores. In five real chats such turns were 15% of the price, so expect roughly that there, plus cheaper searches and reviews.
- A web search costs $0.013 instead of $0.045, with the same 19 links.
- The films of the three runs were not rendered or compared. The one from "Save the most" was shorter (6,500 characters instead of 10,000 to 11,000).
- Sorting: a list of 51 messages in `sort-samples.ts`, real Haiku.

Found on the way: Claude Code refused every file edit when the data folder is reached through a link, because we named the link and it checks the real path. The bearings now name the real folder.

**Not tested:** a whole video with voiceover, render and review with these models; the setting by hand in the app; an account without Opus; a real usage limit.

## Design

- **UI:** one radio list in Settings, General.
- **Logic:** `claude/models.ts` (the one table), `harness/turn/helper-*.ts` (who may help, the sorting, the turn), `harness/turn/bearings-sent.ts`, `engine/claude-cli/argv.ts`.
- **IPC:** `claudeUse` and `claudeEffort` in `settings:get` and `settings:update`.
- **Data:** `claudeUse` and `claudeEffort` in `settings.json`; `helper` on the chat's `turn` block; `bearings-sent.json` in the chat's folder.

## Prior art

Claude Code itself uses a small model for side work and offers `--model`, `--effort` and `--fallback-model`; we use those flags. No library is needed for a table and one short question.

## Out of scope

- Another model for small edits. Measured: it costs more, see ADR 0038.
- Fewer review frames, shorter guides.

## Tasks

- [x] One table of models, the setting, web search and reviewer
- [x] The helper for chores
- [x] Bearings: only what changed
- [x] Measure, docs
- [x] The effort setting
