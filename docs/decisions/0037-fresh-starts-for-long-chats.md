# 0037. Long chats get a fresh start

- Status: accepted (built in spec 101)
- Date: 2027-01-02
- Amends: 0023 (one engine session for the life of a chat)

## Context

The engine reads its whole memory again at every model call. In two real video chats that memory grew from 9,000 to 214,000 tokens and never shrank: 98 calls read 9 million tokens to write 92,000. Since 0034 everything that matters is in the project files, so most of that memory is not needed.

## Decision

1. When the engine's memory is above 45,000 tokens at the end of a turn (25,000 after a break of an hour, when its cache is gone), the next turn starts a **new engine session**.
2. It gets the same rules and bearings as every turn, plus: what the user said and decided in their own words, the newest messages complete, the results of finished jobs, the user's pictures and library items, and the guides of the loaded tools.
3. It never happens while the user interrupts or retries, or after a turn that did not end well.
4. When any part of that cannot be built, the chat goes on in its long session. Nothing is dropped silently.
5. Our own rules replace the general prompt of Claude Code. The date and the project folder, which that prompt gave, are in the bearings.

## Consequences

- The cost of a chat grows with the work in it, no longer with its square.
- The agent may read a file again after a fresh start. So the limit must not be too low: measured at 30,000, a short chat cost as much as before.
- A detail that was said only by the agent, long ago, and never saved is no longer in front of it. It is still in the chat, where `studio_search_chat` finds it.
- Limits that could have been used and were not: a smaller or cheaper model, fewer frames for the reviewer, shorter guides. Each of them could change the result.
