---
id: 101
title: Fewer tokens for the same result
status: done # draft | approved | in-progress | done
---

## Goal

A chat uses far fewer tokens, and the videos and features stay as they are.

Asked for by the owner on 2027-01-02, before the next phase. ADR 0037. Numbers 073 to 100 are kept for the plan.

## User stories

- As a creator, I want long chats to use little of my Claude plan, so that I can make more videos.
- As a creator, I want the agent to still know what I said at the start.

## Acceptance criteria

- [x] The engine reports the size of its memory after each turn; it is saved only when the turn ended well.
- [x] Above 45,000 tokens (25,000 after an hour's break) the next turn starts a new engine session with the handover of ADR 0037.
- [x] Not while the user interrupts or retries, nor after a failed or stopped turn.
- [x] Pictures, library items, finished jobs and the guides of loaded tools are handed over. When a picture cannot be, the long session goes on.
- [x] The handover of the chat stays under 16,200 characters, also for an endless turn.
- [x] The general prompt of Claude Code is replaced by our rules; the date and the project folder are in the bearings.
- [x] The rules ask for few steps: calls that do not need each other go together.
- [x] Measured with the real Claude: the same chat before and after, and nothing said early is lost.

## Design

- **Logic:** `harness/turn/handoff.ts` (when, and what), `handoff-text.ts` (the short chat), `run-engine.ts` (starts the new session), `engine/claude-cli/stream.ts` (`contextTokens`), `argv.ts` (`--system-prompt-file`), `prompt/rules.ts`.
- **Data:** `Session.engineContext`, optional. Chats made before this get it on their next turn.
- **UI, IPC:** none.

## Measured

`tokens.real.test.ts` runs one long chat with the real Claude: 20 messages, `haiku`, one run each, on 2027-01-02. The weights for the price are 1 for new input, 0.1 for cached, 2 for stored, 5 for output.

| Messages 4 to 20 (before them nothing differs) | Before    | After     | Change |
| ---------------------------------------------- | --------- | --------- | ------ |
| Read from the cache                            | 3,646,756 | 1,767,750 | -52%   |
| Stored                                         | 110,345   | 145,967   | +32%   |
| Written by the model                           | 55,173    | 52,013    | -6%    |
| Weighted by price                              | 861,321   | 728,894   | -15%   |

- Over all 20 messages the weighted price was equal (997,992 and 1,002,525): message 3, before any fresh start, happened to write 28,000 tokens instead of 10,000. One run each is not enough to tell small differences.
- The engine's memory reached 143,000 tokens before and stayed near 50,000 after. Both chats still knew the mascot, the forbidden word, the colour and the new sentence at the end.
- Replaying the growth of two real video chats (up to 214,000 tokens) gives about 3 times less reading and a third less by price. That is an estimate: it does not count files read again.
- **Ten times less is not possible with the same result.** What remains is mostly what the model writes and thinks.
- Not measured: a whole video with voiceover, renders and review; other models.

## Out of scope

- A smaller model, fewer review frames, shorter guides: they could change the result.

## Tasks

- [x] Fresh start and handover
- [x] Own rules instead of the general prompt; fewer steps
- [x] Measure before and after
