# Motionwright harness architecture

Status: creator harness accepted 2026-12-11 and built; **director harness** decided 2027-01-02, slices 1 and 2 built · PRD: `docs/PRD.md` · ADRs 0020–0023, 0033–0036 · Build: `docs/BUILD-PLAN.md`
Sources: `docs/research/harness-*.md`, `tool-context-management.md`.

## Principle

The **harness** owns everything product-specific; the **engine** (Claude CLI, later others) only runs a turn. No engine-specific code outside `src/main/engine/<id>/`.

## Director harness (decided, being built)

The agent leads: no fixed list of steps. Three things are fixed: it edits only inside the project folder, every final video goes through the quality gate, and the user has the final say. Parts below marked **today** describe the code until the matching slice (spec 065) ships.

| Area               | Today                                                                                                                      | Target                                                                       | ADR  |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---- |
| Agent access       | App tools, file tools limited to the project folder, and a locked terminal on macOS (`terminal_run`, `src/main/terminal/`) | Also a browser                                                               | 0033 |
| Undo               | Output versions, and a restore point before every turn                                                                     | Restore point before every turn that can edit                                | 0033 |
| Memory of the work | Project record files; direction and decisions sent in full                                                                 | Project record files; direction and decisions never cut                      | 0034 |
| Checks             | Report only, 6 small frames, 3 passes                                                                                      | Quality gate (Broken, Generic), frames chosen by event, independent reviewer | 0035 |

## Components

```
Renderer: SessionSidebar · SessionTabs · Chat · ArtifactPanel · JobQueueSheet (bottom bar)
   │ IPC (sessions:*, chat:*, jobs:*)  ── events: seq-numbered, replayable
Main:
  SessionService   session.json (state) + chat.ndjson (append-only audit log)
  TurnRunner       builds "bearings" (brand kit, brief, plan, loaded packs) → Engine.runTurn → items
  Engine port      runTurn / resume / cancel / capabilities; adapters: claude-cli (now), acp (later)
  ToolHost (MCP)   core tools + tools_find/tools_load/tools_run + session-loaded tools (list rebuilt per turn)
  Catalog          manifests (name, version, hash, summary, keywords, risk, requires), search, tombstones
  Packs            video · image-design · logo · brand-kit · audio · research · studio (core) · jobs (free tier first)
  OutputStore      outputs + versions per session; gallery/collections read across sessions
  JobQueue         lanes per kind (render, still, voice, later model-api), persisted, sized to device
  Library          element library, @-mention resolution
```

## Composition root

`src/main/harness/compose/` is the one place that builds every service and wires the ports together (core, assets, jobs, tools, packs, turns, handlers, engine). `createHarness` in `compose/index.ts` returns the IPC handlers plus `boot` (`wipeLegacyData → queue.recover → bootHarness → startAutoResume`) and `stop`. Other folders import only ports, never each other's concrete services.

## Kernel contracts

The cross-cutting schemas and ports are listed in `docs/BUILD-PLAN.md` (Kernel). Code paths: `src/shared/{sessions,engine,jobs,outputs,elements,chat-blocks,session-events}.ts`, `src/shared/tools/manifest.ts`, `src/main/engine/port.ts`, `src/main/tools/types.ts`, `src/main/harness/ports.ts`.

## Key flows

- **Turn:** user msg → TurnRunner injects bearings → engine streams → normalised items (thread → turn → item: start/delta/complete) → UI. A restore point of the project folder is taken first (`src/main/project/`). Bearings are `DIRECTION.md` and `DECISIONS.md` in full plus app state from `session.json`, never chat history, so they survive compaction (ADR 0034).
- **Tool loading:** a session starts with core tools (≤ 10) + discovery tools. Agent calls `tools_find(query)` → short cards → `tools_load(names)` (returns the pack skill on first load); loaded tools are listed from the next turn, `tools_run` covers the current turn. Core tools and system prompt fixed per session (cache-safe).
- **Long jobs:** a tool enqueues and returns `{jobId, position}` immediately; the agent ends its turn. On completion the harness sends a `<background-result>` message that resumes the session (`--resume`). Jobs persist; those running at a crash become `interrupted`. Per-session pending cap.
- **Directing (spec 068):** the director guide (`harness/prompt/director-guide.ts`) is in every system prompt. A video's `TIMELINE.json` ties scenes and events to spoken phrases; `src/main/timeline/` works out the seconds before each render and writes them into the page and `timeline.js`. `video_look` and `video_verify` show frames at those events (`timeline/moments.ts`).
- **Research browser (spec 071, ADR 0033):** `src/main/browser/` runs the installed Chrome with `puppeteer-core`, one page at a time, each with an empty profile. Its only way out is `gateway.ts`, a proxy in the app with the address rules of `research/guard.ts`; blocking inside the browser is not trusted as a lock. Driven over a pipe, so it ends with the app.
- **Quality gate (spec 069, ADR 0035):** every final video is judged inside its render job by `src/main/quality/` (page, picture, sound, layout), on a copy of the page made when the render started. The result is saved as `quality.json` next to the version: Passed, Needs a look, Not passed or Not checked. A check that cannot run is "not measured", never passed. At boot, finals without a result are checked. `video_verify` runs the same checks on drafts as advice. A failed final gets one more render, then the user decides. Which check may block is in `quality/may-block.ts`, with the evidence in `docs/research/quality-calibration.md`. Images and logos keep their own verify tools with 3 passes.
- **Independent review (spec 070, ADR 0035):** after the gate, `src/main/review/` gives a final to a second agent: its own `claude -p` run with no tools, no MCP server and no saved session. It sees frames first and writes what the film is about, then gets the user's messages, `DIRECTION.md`, `FACTS.md`, the timeline and the gate's results, never the director's replies, `DECISIONS.md` or `PLAN.md`. The app decides from its form: a "must fix" blocks, scores only inform. Gate and review share one fix round; the second review compares both versions blind. Saved as `review.json`. At the usage limit it waits and runs by itself later.
- **Queue UX:** bottom-bar button → sheet listing every job: session, step, status. Sessions show one status set: working · needs you · done · failed · idle (Orca model). Stale "working" resets on boot.
- **Messages mid-turn:** "steer now" vs "queue for later" (exists today).

## Reuse vs build

| Need                       | Choice                                                                                                                                    |
| -------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| Engine swap                | Own `Engine` port. Claude CLI adapter now. Add ACP (`@agentclientprotocol/sdk`, Apache-2.0) adapter for Codex/Gemini/OpenCode later.      |
| Raw-API engines (DeepSeek) | `pi-agent-core`/`pi-ai` (MIT) or Vercel `ai` (Apache-2.0) behind the same port, later                                                     |
| Tool serving               | Existing in-process HTTP MCP server (opencode does the same)                                                                              |
| Catalog search             | MiniSearch (MIT)                                                                                                                          |
| Queue                      | New lane queue in `src/main/jobs/` (W3), porting process code from the old `render/queue.ts` via `git show main:`; p-queue (MIT) optional |
| Storage                    | JSONL + JSON files (ADR 0002); no native SQLite                                                                                           |
| Compaction                 | Engine's own; **today** our state lives in `session.json`, **target** also in the project record files (ADR 0034)                         |
| Not allowed                | `@anthropic-ai/claude-agent-sdk` (proprietary, needs ADR 0005 approval); Mastra/LangGraph in main; AGPL apps (ideas only)                 |

## Decisions (accepted 2026-12-10; user said to take the recommended option where unanswered)

1. Engine is the **Claude Code CLI**, not the Agent SDK (proprietary). Other engines come later as adapters.
2. Jobs the agent is waiting on auto-resume the session; others mark it "needs you".
3. ACP adapter is deferred until a second engine is added.
4. Max 3 concurrent agent turns across sessions (setting).
5. Brand palette/fonts enforced by verify tools (the gate, ADR 0035, builds on them); the rest of the kit is advisory.
6. All jobs persist; only remote (paid) jobs are re-polled after restart.
