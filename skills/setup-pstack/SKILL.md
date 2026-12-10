---
name: setup-pstack
description: Configure which models pstack uses per role and at what reasoning budget. Detects the routes this harness actually offers and writes a rule file that overrides the skill defaults. Use for /setup-pstack, "configure pstack models", "pstack budget", or changing pstack's model choices.
---

# Setup pstack

Write pstack's per-role model rule. The rule file's location is the one thing that differs per harness, so read the **pstack-harness** skill first and use the path it names for this harness. On Cursor that is `~/.cursor/rules/pstack-models.mdc`; on DeepSeek Harness `~/.dsh/pstack-models.md`; on Claude Code `~/.claude/rules/pstack-models.md`; on OpenCode there is no rule file, because it selects a model per agent, so the same table is written into each `pstack-*` agent instead.

## Steps

### 1. Detect available routes

Enumerate the model routes you can actually pass to a delegated subagent in this session. That is the dependable source, not a vendor list you remember.

- **DeepSeek Harness:** call `list_subagent_models` with no arguments for the authorized providers, then with a provider for its models, then with a provider and model for its reasoning efforts.
- **OpenCode:** read `opencode.jsonc` providers, or run `opencode models`.
- **Claude Code:** the `model` values on the `Agent` tool schema, each with its `effort` values.
- **Cursor:** the model slugs `Task` accepts.

If you cannot detect any, ask the user to paste what they have access to. Never write a route you have not confirmed. `inherit-parent` and `auto` are always valid even though nothing detects them: both mean "this role runs on the parent session model".

### 2. Load current state

The default role-to-model mapping is the shape shown in step 5. If the rule file already exists, read it and treat its `# budget` line and its role values as the current choices. Otherwise start from the defaults.

Drop any line whose role is not in step 5. Those are retired roles: older pstack versions used names such as `hardest tasks`, `architect runners`, `reflect tooling`, and `why investigators`, and a rule that still carries one was written by an older version.

A rule without a `# defaults: 3` line came from an older setup, which wrote a line for every role, so some of its values are old defaults rather than choices. Before step 3, treat every value in such a rule as a default, not a decision, and say so when you report back.

Every other value is the user's choice and stays, including an `inherit-parent` or `auto` value. Tell the user which lines you dropped and which values you replaced.

### 3. Budget, map, and confirm

**(a) Ask for a budget.** Offer these three options with these exact labels, and name the current budget when the rule records one. With no rule, say that `large` matches the skill defaults.

- `large — xhigh reasoning`
- `medium — high reasoning`
- `small — medium reasoning`

**(b) Apply it.** Build the working table from the defaults, keeping any role the user already pinned. Each role has a target effort: its default's effort moved by the budget. `large` keeps it, `medium` lowers it one step, `small` lowers it two steps, on the ladder `xhigh` > `high` > `medium` > `low`. No role runs above the top effort this harness offers, and a target at the bottom of the ladder stays there.

Effort is whatever the harness calls it. On a harness with one model per family, move the reasoning effort, not the model name. On a harness whose effort is part of the identifier, change only that part and keep the rest of the identifier intact. If a target lands on a combination the harness does not offer, take the closest one at or below the target in the same family, and mark the role as needing a choice when there is none.

**(c) Show the roles and confirm.** Show every role with its model, marking any route that was not in the detected set as needing a choice. Then ask whether to accept as-is or change specific roles, offering the detected routes at or below the top effort plus `inherit-parent` and `auto`.

For a panel role the value is a list, and one subagent runs per entry, alias entries included, so the list length sets the count. `arena cross-judge pool` is also a list, but Arena runs one judge: it tries only values from a vendor other than the parent's, in list order, so order it by preference. `inherit-parent` or `auto` never judges. `swarm workers` is the default model for every worker unless a race or comparison assigns another model per arm, and it is also the model every verifier runs on.

### 4. Validate

Every real route written must be in the detected set and at or below the top effort. `inherit-parent` and `auto` always pass. If a chosen route is not available, stop and ask again.

### 5. Write the rule

Overwrite the whole file, so re-runs stay idempotent. Keep the comment lines: they are what makes the file legible to the next reader, and they are what a later run reads to detect its own vintage. Shape:

```
# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# A value of `inherit-parent` or `auto` runs the role on the parent session model.
# Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: large (xhigh)
feature, refactoring: <route>
bug-fix: <route>
perf-issue: <route>
hillclimb: <route>
judgment and prose: <route>
arena runners: <route>, <route>, <route>
arena cross-judge pool: <route>, <route>
swarm workers: <route>
interrogate reviewers: <route>, <route>, <route>
```

On Cursor the file keeps its `---` frontmatter with `description` and `alwaysApply: true`; on the other harnesses write the body only. On OpenCode, write these same lines into the `model:` field of each generated `pstack-*` agent, and leave the other agent fields alone.

### 6. Confirm

Tell the user the rule was written, where, and that it applies to new sessions; on OpenCode say plainly that it applies to agents spawned after the edit. Re-running this skill updates it.

### 7. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*` skill, or an existing harness). If not, offer once: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with /create-verification-skill." On yes, invoke it. On no, move on without pushing.

### 8. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with /create-formal-verification-skill." On yes, invoke it. On no, move on without pushing.
