---
id: 102
title: The right model for each step
status: in-progress # draft | approved | in-progress | done
---

## Goal

A creator on a small Claude plan gets more done: simple work runs on a small model, creative work stays on the strongest one.

Asked for by the owner on 2027-01-02: use a lower model when a task needs no thinking, and Opus 5.6 when it does, without losing quality. ADR 0038.

## User stories

- As a creator on the Pro plan, I want "cancel that render" to cost almost nothing, so that my plan is left for the video.
- As a creator, I want the film itself made by the strongest model.
- As a creator with very little usage left, I want one switch that uses about half.

## Acceptance criteria

- [ ] Every call to Claude names its model. Until now none did, so all of them used the account's default (Opus 5.6 on every plan).
- [ ] Settings has "Claude usage": Balanced (default), Save the most, Your account's model.
- [ ] Balanced: Opus directs, Sonnet reviews, Haiku searches the web, sorts messages and does chores.
- [ ] When a model is not available for the account, the next one answers; the work does not stop.
- [ ] A chore is done by a helper on Haiku with a small memory of its own. The helper cannot write, edit, render or design: it does not have those tools.
- [ ] When the helper meets anything else it hands the message over, and the director answers as always.
- [ ] The director knows what the helper did, and its own memory and cache are left alone.
- [ ] First messages, pictures, mentions, long messages, answers to a question or plan, interrupts, retries and job results always go to the director.
- [ ] Parts of the bearings that did not change since the director's last turn are named, not sent again.
- [ ] Measured with the real Claude, before and after.

## Design

- **UI:** one radio list in Settings, General.
- **Logic:** `claude/models.ts` (the one table), `harness/turn/helper-*.ts` (who may help, the sorting, the turn), `harness/turn/bearings-sent.ts`, `engine/claude-cli/argv.ts`.
- **IPC:** `claudeUse` in `settings:get` and `settings:update`.
- **Data:** `claudeUse` in `settings.json`; `helper` on the chat's `turn` block; `bearings-sent.json` in the chat's folder.

## Prior art

Claude Code itself uses a small model for side work and offers `--model`, `--effort` and `--fallback-model`; we use those flags. No library is needed for a table and one short question.

## Out of scope

- Another model for small edits. Measured: it costs more, see ADR 0038.
- Fewer review frames, shorter guides.

## Tasks

- [ ] One table of models, the setting, web search and reviewer
- [ ] The helper for chores
- [ ] Bearings: only what changed
- [ ] Measure, docs
