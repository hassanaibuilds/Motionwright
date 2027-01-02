# 0038. Every step gets the model it needs

- Status: accepted (built in spec 102)
- Date: 2027-01-02
- Amends: 0004, 0020

## Context

The app never named a model, so everything ran on the one the account starts with: Opus 5.6 on every plan, also on Pro. That included cancelling a job, listing voices and passing a search on. Opus costs 2 times as much as Sonnet and about 40 times as much as Haiku.

In five real chats (61 turns), priced as Opus 5.6: a third of the turns only looked something up, operated the app or took in a finished job. They made up 15% of the price, mostly for reading the long memory again.

## Decision

1. One table (`src/main/claude/models.ts`) names the model for each kind of call, with another one to fall back to.
2. **Opus directs**, at the thinking level Claude Code uses by default. Sonnet reviews: it is the model the reviewer was measured with. Haiku passes searches on, sorts messages and does chores.
3. A chore runs in a small engine session of its own. The director's memory and its cache stay untouched, and it is told afterwards what happened.
4. **The small model cannot harm the work**: it gets a fixed list of tools that only look up or operate the app, and may read files but not write them. It hands over whatever is more than that.
5. Only a short message that Haiku clearly calls a chore goes to the helper. Every doubt, error or delay goes to the director.
6. The user chooses how much the director thinks: low, medium (default), high or extra high. Claude Code's `max` is not offered, because it can use up a small plan. The reviewer stays at medium, the level it was measured with.
7. Models are named by alias (`opus`, `sonnet`, `haiku`), so users get the newest version their Claude Code knows; on 2027-01-02 that is Opus 5.6, Sonnet 5.6 and Haiku 5.5.
8. The user can choose "Save the most" (Sonnet directs) or "Your account's model" (as before).

## Measured

One chat of 11 messages, one run each: $1.35 before, $0.78 balanced, $0.34 with Sonnet directing. The six chores in it fell from $0.43 to under one cent. More in spec 102.

## Measured and not done

- **Less thinking for small edits.** Changing the thinking level keeps the cache, but six small edits with Opus cost the same at `low` and `medium` ($0.303 and $0.304) with the same result.
- **Sonnet for small edits only.** The result was practically the same as Opus for half the price. But a switch makes the other model read the page and the project anew (about $0.07), more than Opus needs for the edit with its memory in the cache (about $0.05).
- **Haiku for small edits.** 28 times cheaper and correct, but it rebuilt part of the timeline to make one change. Too risky for the film.

## Consequences

- A short message takes about 2 seconds longer, because it is sorted first.
- A model switch inside one engine session throws its cache away. So never switch the director's model within a chat to save a little.
- The chat does not say which model answered.
