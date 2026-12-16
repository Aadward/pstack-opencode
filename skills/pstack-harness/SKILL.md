---
name: pstack-harness
description: "The OpenCode binding for pstack's poteto-mode workflow: the six roles and when to spawn each, the brief contract, how model selection resolves, and what this harness cannot do. Read once at the start of any poteto-mode run."
disable-model-invocation: true
---

# pstack on OpenCode

Treat this file as the contract every delegated run follows: who you may spawn, what a brief must contain, which model answers, and what to do when a step has no local tool. Where a skill's text disagrees with this file, this file wins — say so in one line and continue.

Read it once per session, before the first delegated step. When a step cannot run here at all, write exactly one line — `Skipped on OpenCode: <step>. <reason>.` — and continue. Do not stop, ask, or retry.

This binding applies whether the session entered through `@poteto-mode` in any agent or through the `pstack-mode` agent. Outside `pstack-mode`, there is no injected role table; resolve models as described below.

## Roles

Pick the role before you write the brief; it fixes the agent, the permissions, and the model route.

| role | agent | use for |
|---|---|---|
| `code` | `pstack-code` | features, refactors, bug fixes, perf work, hillclimbs, and adversarial repros that write tests |
| `judge` | `pstack-judge` | design calls and prose that need taste rather than measurement |
| `worker` | `pstack-worker` | swarm slices, and every verification run |
| `explore` | `pstack-explore` | read-only tracing; denies `edit` and `shell` |
| `reviewer` | `pstack-reviewer` | arena cross-judge and read-only review seats; denies `edit` and `subagent` |
| `comment` | `pstack-comment` | the `no-comments` pass; fixed persona, no `worker.md`, denies `edit` |

All six `pstack-*` subagents deny the `question` tool. Only the parent asks the human, and only for an irreversible action or a genuine preference call.

When two roles could take the slice, take the narrower one: `explore` for a question, `worker` for a check you can state as a command, `code` only when a file has to change.

## Delegation

There is one way to delegate: `pstack_spawn({ role, brief, model?, directory?, background?, description? })`. It creates a fresh child session on the `pstack-<role>` agent with that agent's permissions, applies `model`, and returns the child's final report when blocking. Do not use the native `subagent` tool for playbook work: it has no per-call model override, does not block for the report, and does not prepend the worker contract or this binding. `pstack_spawn` also works from a child session, so nested fan-out can stay flat. It is exposed only in `pstack-mode`, its `pstack-*` child sessions, and sessions that explicitly loaded `@poteto-mode`; other OpenCode sessions do not see it.

The brief you pass has three parts, in this order:

1. The goal, in one sentence.
2. The scope: files, data shape, success criteria.
3. The bar.

For every role except `comment`, `pstack_spawn` prepends the kickoff itself: `Read <abs>/poteto-mode/worker.md before anything else.`, then the absolute path of this binding, then the absolute path of `poteto-mode/SKILL.md` with the instruction to read it in full before any work, including its inline Principles index, and to navigate to a leaf `principle-*` skill whenever it applies one. Those roles also run with `agents/poteto-agent.md` as their role instructions. Never type those lines. Do not restate the operator rules; the child reads them from `worker.md`. The bar you state is the whole bar, so make it a command where you can and add no check above it.

- The brief carries your decisions. Anything the child must not choose, you choose and write down.
- `background: true` returns the child session id and does not block; use `pstack_transcript({ session_id })` with that id to read the later transcript. The default blocks and returns the report, so use background only for parallel work.
- `directory` points the child at a tree from `git worktree add`; it defaults to the current project. A child may spawn its own worker the same way; keep the fan-out as flat as the task allows.
- A run that outlives the session is scheduled, not watched: `automation.create` takes a cron, an interval, or an event trigger.

## Models

- Omit `model`. The call resolves the role's configured route first, then the parent session's model; that is the zero-config default and the right answer unless you are choosing a route for the job or testing one.
- The model file is `$XDG_CONFIG_HOME/opencode/pstack.models.json`, or `~/.config/opencode/pstack.models.json` when `XDG_CONFIG_HOME` is unset; `PSTACK_MODELS_FILE` overrides the path. `/pstack-setup` (or `@setup-pstack`) writes it. Missing file means every role inherits; nothing else is required.
- In `pstack-mode`, the instructions end with a validated table mirroring that file. Under any other agent, including `@poteto-mode`, `pstack_spawn` still resolves the role from the file when you omit `model`; read the file or `opencode models` only when you need a specific route. Never invent a route.
- Rows are keyed by work type: `code` defaults to `feature, refactoring`, `judge` to `judgment and prose`, `worker` to `swarm workers`, `reviewer` to the first `interrogate reviewers` entry; `explore` and `comment` inherit. The `bug-fix`, `perf-issue`, and `hillclimb` rows are passed explicitly by their playbooks. Panel rows are arrays, and the arena, interrogate, and swarm skills pass one route per seat.
- A route is `provider/model`, with an optional `#variant` for reasoning level. `auto` and `inherit-parent` both mean omit the model.
- An invalid route fails loudly. Do not retry it: fall back to the role default, then the parent, and say in one line which you used.

## Verification

- `create-verification-skill` writes a project skill at `.opencode/skills/verify-<app>/SKILL.md`; a user-wide skill lives under `~/.config/opencode/skills/`.
- Evidence must name a command whose output you can paste. A check this harness cannot run is not evidence.

## What this harness does not have

- **A todo tool.** Keep the plan in the reply as a list and rewrite it at each phase boundary, or write a `workorder.md` when the run has to survive compaction.
- **A hosted VM.** `directory` on a local worktree is the whole of running somewhere else.
- **A review-bot product.** PR comments from a bot are ordinary review threads; triage them with `gh`.
- **Cross-session search.** `pstack_transcript({ session_id?, list?, last?, chars? })` reads one session's transcript; there is no index across sessions.
- **A delegated worker that asks.** Subagents have the `question` permission denied. It takes the reversible choice and reports it; `question` is yours, for an irreversible action or a genuine preference call.
- **Path-scoped skill triggers.** OpenCode skill frontmatter has no `paths` field, so file globs cannot load a skill automatically, and every skill stays hidden (`autoinvoke: false`). `poteto-mode` routes `.ts`/`.tsx` work to [`../typescript-best-practices/SKILL.md`](../typescript-best-practices/SKILL.md). If it is not loaded on a `.ts`/`.tsx` task, invoke `@typescript-best-practices` or read that path before the first edit.
