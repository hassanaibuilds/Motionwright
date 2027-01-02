---
id: 103
title: Live progress in the chat
status: draft # draft | approved | in-progress | done
---

## Goal

While the agent works, the user always sees what it does now, how long it has taken, and that it is alive.

## Why

On 2027-01-02 a real chat sat on three grey lines for 2½ minutes ("Listing voices", "Loading tools", "Editing a file") and the user thought it was stuck. Two causes:

1. A real delay: listing voices started the whole voice engine just to check it. Fixed separately (`fix(audio)`), not part of this spec.
2. The screen could not tell "busy" from "stuck". No clock runs while the agent works; "Worked for 24s" comes only at the end. The app already sends a live activity and the start time of the turn (`Activity`, `TurnClock`), but no screen shows them. A step that writes a long file shows nothing new until the whole file is written.

## User stories

- As a user, I want a clock and a moving sign while the agent works, so that I know it is not stuck.
- As a user, I want to see which step takes long and for how long, so that I can wait or stop.
- As a user, I want finished work folded into one line, so that the chat stays easy to read.

## Acceptance criteria

- [ ] The steps of one turn are grouped in one record. While it runs, its head says "Working" with a moving sign and a clock that ticks every second.
- [ ] Every running step shows its own clock. A finished step shows how long it took; times under 0.1 s are not shown.
- [ ] From the start to the end of a turn there is always one live line. Between two steps it says "Thinking", with a clock.
- [ ] A finished step reads as done: "Listed voices", "Edited DECISIONS.md". A failed one says "Failed" and shows the reason.
- [ ] A step that writes a long input shows that it grows, for example "Writing the video · 4,200 characters".
- [ ] A step that runs for over 60 s adds one calm line: "This step is taking longer than usual. You can keep waiting, or press Stop." It is not shown as an error.
- [ ] The record folds when the turn ends: "Worked for 1m 12s · 7 steps". A stopped or failed turn stays open at the step where it ended. What the user opened or closed by hand stays that way.
- [ ] While a background job goes on after the turn (voiceover, render), the last line of the chat says what is running, how far it is, and that the agent carries on by itself.
- [ ] Messages, plans, questions, outputs and job cards are never folded away.
- [ ] Old chats open with their steps grouped and folded. Nothing in saved chats changes.
- [ ] Screen readers hear a new step once, never the seconds. With reduced motion nothing moves except the numbers.
- [ ] No extra tokens: no new instruction to the model and no extra call.

## Design

- **UI:** `components/chat/record/`: `WorkRecord` (head and fold), `StepRow`, `LiveLine`, `JobWaitLine`; one shared one-second timer that runs only while something is live. Astryx: `Collapsible`, `StatusDot`, `Text`, `Spinner` (check each with the Astryx CLI first).
- **Logic:** `lib/chat/group-steps.ts` (pure: blocks, activity and clock in; records out), `lib/chat/elapsed.ts` (pure). `stream.ts` also reports the size of a tool input while it streams; `stream-blocks.ts` sends it as a screen-only patch, at most twice a second.
- **IPC:** no new channel. New engine event `tool-progress` with the number of characters.
- **Data:** nothing new is saved. `ToolCallBlock` gets an optional, screen-only `written`.

## Prior art

Open Design (`nexu-io/open-design`, Apache-2.0, 114,395 stars on 2027-01-02, read at `a23b2a3`):

- Taken over: one record per turn with a "Working" head and clock, a clock on every running row (`ExecutionShell.tsx`, `ToolRow.tsx`), "Thinking" as a row and never in place of the head, folding at the end, the user's own fold choice wins, no time when it is not known (`format.ts`).
- Learned from their notes: rows that appear only when a call is done hid a 14-minute step, so running rows are shown at once.
- Different here: they removed "slow to respond, waiting N s" from the head because it read like a fault. Ours is one calm line under the slow step, without a second clock.
- Not copied: their components, styles and icons; we build on Astryx. If code is adapted after all, it is named in `docs/THIRD-PARTY.md`.

## Out of scope

- Steps grouped under the items of a plan: the model would have to report each item, which costs tokens.
- The text of the model's thinking: Claude sends it empty.
- The "3 failed" badge of the queue.

## Tasks

- [ ] `elapsed` and `group-steps` with tests, on a copy of the events of the chat above
- [ ] `WorkRecord` and `StepRow` with clocks and folding
- [ ] The live line between steps and the calm line after 60 s
- [ ] The growing size of a long input, from the engine to the row
- [ ] The line for a job that goes on after the turn
- [ ] Look at it in the running app: a live turn, a long step, a stop, a failure, an old chat

## Open questions

- None.
