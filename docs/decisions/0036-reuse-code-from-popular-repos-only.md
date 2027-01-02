# 0036. Reuse code only from popular repos

- Status: accepted
- Date: 2027-01-02
- Amends: 0018 (integrate open source before building)
- Research: `docs/research/director-harness-rnd.md` (D21, D24)

## Context

0018 allows reuse of any repo whose licence permits it. Many small video repos have good ideas but little evidence that their code is maintained or safe.

## Decision

- Code is reused only from repos with **1,000 or more stars** and a licence that allows it (licence rules stay as in 0005).
- Everything else is **ideas only**: read it, then write our own. This includes UI Perspective Shots, video-director and DirectorSKILL.
- Check the star count and the licence file again at the time of reuse.

## Consequences

- Some things get written by us even when a small repo already has them.
