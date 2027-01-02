# Specs (Spec-Driven Development)

Specs are the source of truth. Code follows the spec, never the reverse.

## Workflow (one slice at a time)

1. **Spec** – copy `_templates/feature.md` to `features/NNN-name.md`. Fill goal, user stories, acceptance criteria, IPC contract changes. Status `draft`.
2. **Review** – user approves → status `approved`. No code before this.
3. **Plan** – list vertical-slice tasks in the spec's `Tasks` section (UI → logic → IPC → data).
4. **Build** – tests first (`/tdd`), one atomic Conventional Commit per task. Run `pnpm check` before each commit.
5. **Verify** – tick every acceptance criterion; status `done`.

## Rules

- One spec = one vertical slice. Keep each under ~150 lines.
- New IPC channel? Update `src/shared/ipc/contract.ts` first (Zod), reference it in the spec.
- Domain terms live in `docs/GLOSSARY.md`; non-obvious decisions in `docs/decisions/`.
- Read only the spec you are working on, plus `CLAUDE.md`. Do not load all specs.

## Index

Earlier specs (001–045) described the generation-based app and were removed on 2026-12-11 (git history keeps them). The harness rewrite starts at 046.

| ID  | Feature                                           | Status      |
| --- | ------------------------------------------------- | ----------- |
| 046 | Creator harness (umbrella)                        | done        |
| 047 | Engine and turn runner                            | done        |
| 048 | Tool platform                                     | done        |
| 049 | Job queue and queue sheet                         | done        |
| 050 | Sessions, tabs, shell and chat UI                 | done        |
| 051 | Creative packs                                    | done        |
| 052 | Support packs                                     | done        |
| 053 | Outputs, elements and asset pages                 | done        |
| 065 | Director harness core (umbrella)                  | in-progress |
| 066 | Project record, file editing and restore points   | done        |
| 067 | Locked terminal                                   | done        |
| 068 | Director guide, timeline file and frames by event | done        |
| 069 | Quality gate with calibrated checks               | done        |
| 070 | Independent reviewer and one fix round            | done        |
| 071 | Browser for research                              | done        |
| 072 | Remake the intro (proof of the core)              | in progress |
| 101 | Fewer tokens for the same result                  | done        |
| 102 | The right model for each step                     | done        |
| 103 | Live progress in the chat                         | draft       |

## Skills mapped to the workflow (Matt Pocock, in `.claude/skills/`)

| Stage                   | Skill                                                                           |
| ----------------------- | ------------------------------------------------------------------------------- |
| Stress-test an idea     | `/grill-me`, `/grill-with-docs`                                                 |
| Domain language / ADRs  | `/domain-modeling` (writes `docs/GLOSSARY.md`)                                  |
| Spec from conversation  | `/to-spec` (or fill `_templates/feature.md` by hand)                            |
| Break spec into tickets | `/to-tickets`                                                                   |
| Build                   | `/tdd`, `/implement-spec`, `/implement`                                         |
| Bugs / review / PR      | `/diagnosing-bugs`, `/code-review`, `/pr`                                       |
| Design / research       | `/codebase-design`, `/improve-codebase-architecture`, `/prototype`, `/research` |
| Between sessions        | `/handoff` (short summary instead of carrying a long chat)                      |

First time only: run `/setup-matt-pocock-skills` to choose the issue tracker (GitHub or local markdown) and triage labels.
Pruned from the full pack on purpose (writing/teaching/exercise skills) to keep session context small. Re-add with `npx skills@latest add mattpocock/skills`.
