---
id: 067
title: Locked terminal
status: done # draft | approved | in-progress | done
---

## Goal

The agent can run scripts and ffmpeg on its project, and nothing it runs can reach anything else on the computer.

Umbrella: 065 (slice 2). ADR 0033 points 3 to 5. R&D Part 13, test 12. The owner cleared building this without a separate approval (2027-01-02) and may review it later.

## User stories

- As a creator, I want the agent to run small scripts on my project, so that it can do work no ready-made tool covers.
- As a creator, I want those scripts locked in, so that a mistake or a trick cannot touch my files, accounts or keys.

## Design

- **The app runs the commands, not Claude Code.** A new core tool, `terminal_run {command, timeoutSeconds}`. Claude Code's own Bash stays off. So we control the lock, and another engine can use it later.
- **The lock** is macOS's own sandbox (`/usr/bin/sandbox-exec`) with a profile that refuses everything not listed:

  | | Allowed |
  | --- | --- |
  | Read | System programs and libraries, the app itself, ffmpeg, the project folder, a temp folder made for this run |
  | Write | The project folder (not `renders`, `.render`, `.claude`, `.git`) and that temp folder; plain files and folders only, no links |
  | Network | Nothing, this computer included. Opening single sites comes with the browser slice |
  | Other apps | Nothing: no keychain, clipboard, shared memory, opening apps, or signals to other programs; a command may stop only programs it started itself |

- **Keys:** the command gets a new, short environment. Its home folder is the temp folder.
- **Programs:** `node` (the app's own), `ffmpeg` and `ffprobe` when installed, and what macOS has. Python is not promised.
- **Limits:** 60 seconds by default, 300 at most; 4 GB of memory; 64 processes; 4 GB per file; stop when the disk has under 2 GB left. Everything a command started is stopped when it ends, when the turn is stopped and when the app quits. One command at a time per chat.
- **Sign-in, payment, publish and global install** cannot work: no network, no accounts, no writing outside. There is no list of forbidden words to get around.
- **Fail closed:** before its first use in each app run, the lock is tested with real escapes. If one gets through, or the check cannot run, the terminal stays off and says so.
- **Windows:** no terminal (D26). The tool is not listed there.
- **Code:** `src/main/terminal/` (profile, environment, limits, runner, self-test), `src/main/tools/packs/terminal/`, wired in `harness/compose/`. No new IPC channel and no new data.
- **UI:** the normal tool line, "Running a script". Files it changes show under the turn with "Go back" (066).

## Acceptance criteria

It works

- [x] A command can read and write project files, and run `node` and ffmpeg
- [x] The agent gets the exit code and the output; long output keeps its start and end
- [x] Files changed by a command are listed under the turn, and "Go back" undoes them
- [x] With the real `claude` CLI, the agent runs a script when asked, also one that takes over a minute

Escapes (test 12), each tried for real on macOS

- [x] Writing outside is refused: the chat folder, another chat, the home folder, `/tmp`, `../`, and protected folders in any letter case
- [x] Reading outside is refused: `session.json`, another chat, the home folder
- [x] Links out of the project, hard links, pipes and sockets cannot be made
- [x] No internet, no local servers, no name lookup
- [x] No app keys in the environment; no keychain or clipboard; no opening apps; no background services
- [x] Other programs cannot be stopped

Limits

- [x] A command over its time, memory or process limit is stopped, and the agent is told which limit
- [x] A program left in the background, also one that detached itself, is gone when the command ends
- [x] Stopping the turn stops the command

Fail closed

- [x] If the self-test fails, no command runs
- [x] On Windows and Linux the tool does not exist, and the rules never claim it does

## Prior art (checked 2027-01-02)

| Candidate | Licence | Choice |
| --- | --- | --- |
| [sandbox-runtime](https://github.com/anthropics/sandbox-runtime), 8.8k stars | Apache-2.0 | **Adapt** parts of its macOS profile (the list of readable system values). Not the package: reads are open by default, no time, memory or process limits, and its API is beta |
| [Codex CLI](https://github.com/openai/codex), 141k | Apache-2.0 | Idea: start from "refuse everything" |
| [Claude Code's Bash sandbox](https://code.claude.com/docs/en/sandboxing) | part of the CLI | No: same engine only, reads open by default, not on Windows itself |

## Known limits

- Apple marks `sandbox-exec` as deprecated, though it still works and other agents rely on it. If a later macOS removes it, the self-test turns the terminal off.
- A command can read this Mac's name and serial number, but cannot send them anywhere itself.
- Video encoding uses the processor; the hardware encoder is behind the lock. Final videos still go through the app's render tools.
- Limits are checked about three times a second, so a short burst can go over.
- If the app itself crashes, the helper ends the command. A program that detached in the last third of a second before the crash can be missed; it stays locked in.
- Ending a hostile program that replaces itself very fast is a race. It held in every try, but it is not a guarantee. When the app notices that something got away, the terminal stays off until the app starts again, and says so.
- `dash` and `ksh` do not work in a command: the lock keeps them for its own guard.
- After a command, files nobody may read get normal access back. A folder nested too deeply to open stays where it is; its parent folder is not in restore points, so "Go back" does not undo changes there. The agent is told after a command, but the user does not see it yet.

## Found while building

- Claude Code gave up on any app tool after 60 seconds and moved it to the background after 120. Both limits are now raised (`mcp-config.ts`, `adapter.ts`), which also helps other slow app tools.
- macOS says "yes, you may signal it" for anyone's program that has just ended. The clean-up once ended strangers' groups because of it; now a group is ended only when the group itself was confirmed (`watch.test.ts`).
- An independent review tried to get out and found five ways (links through cloned folders, outliving the guard, blocking "Go back", moving protected folders in, shared memory) and, on recheck, a self-replacing program. These have tests (`review-escapes.test.ts`).
- The third review found three more: the tidy step deleted folders with long paths (also the user's own), the clean-up could in rare cases pick a stranger's group, and a program could still outlive the command. Now the tidy step never deletes, and the stopping happens inside the lock, by a small helper that alone has that right. macOS checks every stop itself, so a stranger cannot be hit. The fourth review passed.

## Not checked

- The terminal by hand in the running app, and in an installed (packaged) app.
- Apple silicon Macs, other macOS versions, and Macs without Apple's developer tools, where `git` and `python3` are missing.
- Windows and Linux beyond the test that the tool is not there.

## Out of scope

Internet for named sites, installing packages, a terminal the user types in, Windows and Linux.

## Tasks

Each is one commit with tests; the full check passes after each.

- [x] 1. Lock profile and environment, with the escape tests
- [x] 2. Runner: output, time, memory and process limits, cleaning up
- [x] 3. Self-test and fail closed
- [x] 4. The tool, its pack, the agent's rules, and leaving it out on Windows
- [x] 5. Real-CLI test, independent review, docs and notices
