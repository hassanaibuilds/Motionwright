---
id: 067
title: Locked terminal
status: in-progress # draft | approved | in-progress | done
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
  | Other apps | Nothing: no keychain, clipboard, opening apps, or signals to other programs |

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

- [ ] A command can read and write project files, and run `node` and ffmpeg
- [ ] The agent gets the exit code and the output; long output keeps its start and end
- [ ] Files changed by a command are listed under the turn, and "Go back" undoes them
- [ ] With the real `claude` CLI, the agent runs a script when asked, also one that takes over a minute

Escapes (test 12), each tried for real on macOS

- [ ] Writing outside is refused: the chat folder, another chat, the home folder, `/tmp`, `../`, and protected folders in any letter case
- [ ] Reading outside is refused: `session.json`, another chat, the home folder
- [ ] Links out of the project, hard links, pipes and sockets cannot be made
- [ ] No internet, no local servers, no name lookup
- [ ] No app keys in the environment; no keychain or clipboard; no opening apps; no background services
- [ ] Other programs cannot be stopped

Limits

- [ ] A command over its time, memory or process limit is stopped, and the agent is told which limit
- [ ] A program left in the background, also one that detached itself, is gone when the command ends
- [ ] Stopping the turn stops the command

Fail closed

- [ ] If the self-test fails, no command runs
- [ ] On Windows and Linux the tool does not exist, and the rules never claim it does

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

## Out of scope

Internet for named sites, installing packages, a terminal the user types in, Windows and Linux.

## Tasks

Each is one commit with tests; the full check passes after each.

- [ ] 1. Lock profile and environment, with the escape tests
- [ ] 2. Runner: output, time, memory and process limits, cleaning up
- [ ] 3. Self-test and fail closed
- [ ] 4. The tool, its pack, the agent's rules, and leaving it out on Windows
- [ ] 5. Real-CLI test, independent review, docs and notices
