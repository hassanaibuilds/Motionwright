# 0035. A quality gate and an independent reviewer for final videos

- Status: accepted (not built yet; spec 065, slices 4 and 5)
- Date: 2027-01-02
- Replaces: the "verify, then at most 3 passes" loop of the harness (PRD R6, `docs/HARNESS-ARCHITECTURE.md`)
- Research: `docs/research/director-harness-rnd.md` (D9 to D11, Parts 4 to 6)

## Context

Today checks report problems but never block, look at six small frames, and do not measure stillness, repeated layouts or sound. A video with missing fonts was still shown.

## Decision

1. Every final video goes through the gate. This is one of three fixed rules, with "edit only inside the project folder" and "the user has the final say".
2. Two levels: **Broken** (technically wrong, always blocked) and **Generic** (looks like slop or a slide deck; must be fixed unless the user asked for it, the plugin allows it, or the reviewer agrees it helps, with the reason saved).
3. Every check returns **passed, failed, needs a look or not measured**. "Not measured" never counts as passed.
4. A check may block only after it fails on known bad examples, passes on good examples of the same format, and its false alarms are written down. Until then it says "needs a look".
5. A **separate reviewer agent** that never saw the making judges the result from the user's words, the direction, the facts, the measurements and frames.
6. One fix round and one re-check. If it still fails, show it marked **"Not passed"** with reasons.

## Consequences

- Reviews add Claude usage and time.
- Limits start as proposals and change as the example sets grow.
- The gate cannot prove a video is good. The user decides.
