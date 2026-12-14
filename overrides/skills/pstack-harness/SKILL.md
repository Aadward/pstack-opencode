---
name: pstack-harness
description: "The OpenCode binding for pstack: the six roles and when to spawn each, the brief contract, how model selection resolves, and what this harness cannot do. Read once at the start of any pstack run."
disable-model-invocation: true
---

# pstack on OpenCode

Treat this file as the contract every delegated run follows: who you may spawn, what a brief must contain, which model answers, and what to do when a step has no local tool. Where a skill's text disagrees with this file, this file wins — say so in one line and continue.

Read it once per session, before the first delegated step. When a step cannot run here at all, write exactly one line — `Skipped on OpenCode: <step>. <reason>.` — and continue. Do not stop, ask, or retry.

## Roles

Pick the role before you write the brief; it fixes the agent, the permissions, and the model route.

| role | agent | use for |
|---|---|---|
| `code` | `pstack-code` | features, refactors, bug fixes, perf work, hillclimbs |
| `judge` | `pstack-judge` | design calls and prose that need taste rather than measurement |
| `worker` | `pstack-worker` | swarm slices, and every verification run |
| `explore` | `pstack-explore` | read-only tracing; it denies `edit` and `shell`, so check `git status` after |
| `reviewer` | `pstack-reviewer` | arena and interrogate seats that attack a diff |
| `comment` | `pstack-comment` | the `no-comments` deletion pass; a fixed persona, no `worker.md`, no application edits |

When two roles could take the slice, take the narrower one: `explore` for a question, `worker` for a check you can state as a command, `code` only when a file has to change.

## Delegation

There is one way to delegate: `pstack_spawn({ role, brief, model?, directory?, background? })`. It starts the child on the `pstack-<role>` agent, applies that role's model and permissions, and returns its report. Do not spawn with the native `subagent` tool; it applies neither.

The brief is four things, in this order:

1. The first line, `Read <abs>/poteto-mode/worker.md before anything else.`, with `<abs>` the absolute path of the folder that holds `worker.md`. `pstack_spawn` writes it for every role except `comment`, so you never type it.
2. The goal, in one sentence.
3. The scope: files, data shape, success criteria.
4. The bar.

Do not restate the operator rules; the child reads them from `worker.md`. The bar you state is the whole bar, so make it a command where you can and add no check above it.

- The brief carries your decisions. Anything the child must not choose, you choose and write down.
- `background: true` returns the session id and does not block; the default blocks and returns the report. Use background only when you have other work to do meanwhile.
- `directory` points the child at a tree from `git worktree add`. A child may spawn its own worker the same way; keep the fan-out as flat as the task allows.
- A run that outlives the session is scheduled, not watched: `automation.create` takes a cron, an interval, or an event trigger.

## Models

- Omit `model`. The call resolves the role's route first, then the parent session's model; that is the zero-config default and the right answer unless you are testing a route.
- The role table is the block that ends your `pstack-mode` instructions: one row per role, already validated against the routes this session offers. Use it; never invent a route.
- The rows are keyed by work type, not by role: `code` reads `feature, refactoring`, `judge` reads `judgment and prose`, `worker` reads `swarm workers`, `reviewer` reads `interrogate reviewers`. `explore` and `comment` have no row and inherit.
- A route is `provider/model`, with an optional `#variant` for reasoning level. `auto` and `inherit-parent` both mean omit the model.
- The table is one file, `~/.config/opencode/pstack.models.json` (`$XDG_CONFIG_HOME/opencode/...`), and `/pstack-setup` is what writes it. Nothing else is required.
- An invalid route fails loudly. Do not retry it: fall back to the role default, then the parent, and say in one line which you used.

## Verification

- `create-verification-skill` writes a project skill at `.opencode/skills/verify-<app>/SKILL.md`; a user-wide skill lives under `~/.config/opencode/skills/`.
- Evidence must name a command whose output you can paste. A check this harness cannot run is not evidence.

## What this harness does not have

- **A todo tool.** Keep the plan in the reply as a list and rewrite it at each phase boundary, or write a `workorder.md` when the run has to survive compaction.
- **A hosted VM.** `directory` on a local worktree is the whole of running somewhere else.
- **A review-bot product.** PR comments from a bot are ordinary review threads; triage them with `gh`.
- **Cross-session search.** `pstack_transcript({ session_id?, list?, last?, chars? })` reads one session's transcript; there is no index across sessions.
- **A delegated worker that asks.** It never calls the `question` tool: it takes the reversible choice and reports it. `question` is yours, for an irreversible action or a genuine preference call.
