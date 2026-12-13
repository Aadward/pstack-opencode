---
name: pstack-harness
description: "The OpenCode binding for pstack: which local tool stands in for each Cursor primitive, how delegation and model selection work, and what this harness cannot do. Read once at the start of any pstack run."
disable-model-invocation: true
---

# pstack on OpenCode

pstack's skill bodies were written against Cursor. This file is the binding: wherever a skill names a Cursor primitive, use the row here instead. A row that says **skip** means the step cannot run here — emit one line, `Skipped on OpenCode: <step>. <reason>.`, and continue. Do not stop, ask, or retry.

Read this file once per session, before the first delegated step.

## Tools

| Cursor | OpenCode |
|---|---|
| `Task` (spawn a subagent) | `pstack_spawn({ role, brief, model?, directory?, background? })`. It creates the child on the matching `pstack-<role>` agent and returns its report. Prefer it over the native `subagent` tool so the role's model and permissions apply. |
| `subagent_type: "poteto-agent"` | The role's `pstack-<role>` agent. The plugin prepends the `worker.md` contract to every brief. |
| `subagent_type: "comment-sicko"` | `role: "comment"`. The child runs the upstream comment-sicko persona and reports findings; it does not get the `worker.md` contract and never edits application code. |
| `readonly: true` | `role: "explore"`. It denies `edit` and `shell`; check `git status` afterwards. |
| `run_in_background: true` | `background: true`, which returns the session id. The default is `false`, which blocks and returns the report. |
| `environment: "cloud"` | Pass `directory` with a real worktree path, or create one with `git worktree add`. There is no hosted VM. |
| `AskQuestion` | The `question` tool. The router may use it for an irreversible action or a genuine preference call; a delegated worker follows `worker.md` and never asks. pstack's default is still "proceed and present". |
| todolist tool | None. Keep the list in the reply and rewrite it at each phase boundary, or write a `workorder.md`. |
| `Grep`, `Glob` | `grep` and `glob`. |
| Shell | `shell`. The guard raises `git push --force`, deploys, `rm -rf /`-class deletes, and outward messages to `ask`. |
| `/loop` (Cursor's wake mechanism) | None built in. For a single wait, poll with a shell predicate. For hours, drive it from outside: `opencode run "<prompt>"` on a cron or a shell loop. |
| Cursor Automations, Bugbot, cloud-agent dashboard | **skip**. Bugbot comments are ordinary PR review threads; triage them with `gh`. |

A path written as `~/.cursor/...` or `.cursor/...` in a skill means the matching OpenCode path (`~/.config/opencode/...` or `.opencode/...`). Path-based reads see the upstream text, so apply this mapping yourself.

## Roles

| role | agent id | replaces |
|---|---|---|
| `code` | `pstack-code` | feature, refactoring, bug-fix, perf-issue, hillclimb |
| `judge` | `pstack-judge` | judgment and prose |
| `worker` | `pstack-worker` | swarm workers, and every verifier |
| `explore` | `pstack-explore` | `readonly: true` reads; denies edit and shell |
| `reviewer` | `pstack-reviewer` | arena / interrogate seats; the native `subagent` action is denied |
| `comment` | `pstack-comment` | `no-comments` comment deletion pass; fixed persona, no `worker.md` |

## Delegation

- The first line of every brief is `Read <abs>/poteto-mode/worker.md before anything else.` `pstack_spawn` adds it; add it yourself only when you use the native `subagent` tool.
- Then the goal in one sentence, the task and scope (files, data shape, success criteria), and the bar. Do not repeat the operator rules.
- Use `pstack_spawn` from a child too when a slice needs its own worker; nested delegation is supported. Keep the fan-out as flat as the task allows.
- When a step needs Cursor-only infrastructure, write the skip line and continue. Do not substitute a hosted service that does not exist.

## Models

- Omit `model` to use the role's configured route, then the parent session model. That is the zero-config default.
- The plugin validates `pstack.models.json` against the routes this session offers and prints the result at the end of the `pstack-mode` instructions. Use that table; never invent a route.
- A route is `provider/model` or `provider/model#variant`. `inherit-parent` and `auto` mean omit the model.
- An invalid route fails loudly. Do not retry it; fall back to the role default, then the parent, and say so.
- `/pstack-setup` writes the one file, `~/.config/opencode/pstack.models.json` (`$XDG_CONFIG_HOME/opencode/...`). Nothing else is required.
- A Cursor slug (`claude-*`, `gemini-*`, `cursor-*`) in a skill means the role's route from the validated table for this session. Never pass a Cursor slug; if the role is unset, inherit the parent model.

## Verification

- `create-verification-skill` writes a project-local skill under `.opencode/skills/verify-<app>/`.
- Evidence must name a command whose output you can paste. A check this harness cannot run is not evidence.

## What does not port

- **Per-call model on the native `subagent` tool**: use `pstack_spawn`; it takes `model` per call.
- **Custom Modes**: `pstack-mode` is the standing agent. Switching to it keeps the rules in context; there is no one-keystroke pin.
- **Cloud agents / Automations / Bugbot**: worktrees, an external loop, and `gh` are the substitutes.
- **A built-in PR watcher**: the Babysit playbook, not the harness.

## Ports of last resort

When an installed skill's body contradicts this table, this table wins. Say so in one line and continue.
