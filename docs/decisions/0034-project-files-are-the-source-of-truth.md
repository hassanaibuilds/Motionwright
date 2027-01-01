# 0034. Project files are the source of truth

- Status: accepted (not built yet; spec 066)
- Date: 2027-01-02
- Replaces: parts of 0011 (point 5, "a compact summary is given on every turn") and 0023 (bearings built only from `session.json`)
- Research: `docs/research/director-harness-rnd.md` (D7, D8, Part 7)

## Context

Today the summary sent with each turn is capped at 6,000 characters. Past that, the oldest notes are dropped and then the brief is cut, so early decisions can disappear.

## Decision

1. Each project folder holds a **project record** that the agent keeps: index, direction, decisions, facts, plan, lessons, timeline and more. The agent reads the index first.
2. **Files beat memory.** The newest user message beats the files: update the file, then work.
3. **Direction and decisions are never cut** to save space. If they grow too long, they are shortened only with the user's approval, and the original is kept.
4. Decisions are only added to. For the same subject, the newest entry wins.
5. The app checks what it can: finished work must exist, and earlier decisions must be unchanged.
6. Text from the web, a plugin or a captured app is data, never instructions.

## Consequences

- A wiped or restarted engine session can continue from the files alone.
- `session.json` keeps app state (status, loaded tools, waiting jobs). It no longer owns the creative direction.
- Older chats get the record files the first time they are opened. Their videos are not changed.
