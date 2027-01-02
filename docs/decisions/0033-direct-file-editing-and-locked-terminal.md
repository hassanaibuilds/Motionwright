# 0033. The director edits project files directly, with a locked terminal

- Status: accepted (points 1 and 2 built in spec 066, points 3 and 4 in spec 067 for macOS; opening single sites is not built yet)
- Date: 2027-01-02
- Replaces: parts of 0011 (point 3, "no general shell access"), 0020 (point 3, `--tools ''`) and 0021 (the consequence that `--tools ''` stays)
- Research: `docs/research/director-harness-rnd.md` (D4, D5, D26, Part 13)

## Context

The agent can only change files through app tools, and is told it has no shell and no file access. The same open-source video repos give clearly better results when used directly in Claude Code, which can edit files and run their scripts.

## Decision

1. The agent gets Claude Code's file tools (read, edit, write, find, search), limited to **one project folder per chat**. The app enforces the limit with the CLI's permission options, not only with instructions.
2. Every turn that can edit files starts with an automatic **restore point**. "Go back" in the chat undoes a turn. Direct editing and restore points always ship together.
3. The agent gets a **locked terminal**: writes only in the project folder and a temporary folder, the home folder is not readable, no internet unless a named site is allowed, no API keys, limits on time, memory and processes, and sign-in, payment, publish and global-install commands are blocked.
4. If the terminal cannot be locked safely on Windows, Windows ships **without** it and uses app tools instead.
5. The app's own tools (render, voice, jobs, confirmation cards) stay. Deleting, spending, sharing and installing still need a confirmation card.

## Consequences

- The app now guards a wider boundary. Tests must try to escape it, on macOS and on Windows.
- The rest of 0011, 0020 and 0021 stays: typed chat blocks, one harness with a swappable engine, and harness-owned tool loading.
- A future engine must offer the same folder limit, or run with app tools only.
