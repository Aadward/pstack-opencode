---
name: setup-pstack
description: Configure which models pstack uses per role and at what reasoning budget. Detects the routes this session actually offers and writes one JSON file that overrides the defaults. Use for /pstack-setup, /setup-pstack, "configure pstack models", "pstack budget", or changing pstack's model choices.
---

# Setup pstack

pstack works with no model file at all: every role then inherits the session model. This skill is the optional step that gives roles different models.

OpenCode takes a model per agent, not per task, so the file is read when `pstack_spawn` creates a child and when the plugin registers the agents. One file, one source of truth.

The `/pstack-setup` command passes you the absolute path. When you were not started that way, the path resolves the same way as in [`pstack-harness`](../pstack-harness/SKILL.md#models): `PSTACK_MODELS_FILE` if set, else `$XDG_CONFIG_HOME/opencode/pstack.models.json`, or the default `~/.config/opencode/pstack.models.json` when `XDG_CONFIG_HOME` is unset.

## Steps

### 1. Detect available routes

Use what this session can actually run, not a vendor list you remember.

- If you are in `pstack-mode`, its instructions list the routes the plugin already validated this session.
- `opencode models` lists `provider/model` routes.
- A route is `provider/model` or `provider/model#variant`, for example `opencode-go/deepseek-v4.1-flash`.

If you cannot detect any route, ask the user to paste what they can access. Never write a route you have not confirmed. `inherit-parent` and `auto` are always valid: both mean "run on the parent session model".

### 2. Load current state

Read the model file if it exists. Its `budget` and its role values are the current choices; otherwise start from the defaults, which are all `inherit-parent`.

Keep only roles in step 5. A role that step 5 does not name was written by an older pstack and is dropped, and you say which ones you dropped.

### 3. Budget, map, and confirm

**(a) Ask for a budget.** Offer these three options with these exact labels, and name the current budget when the file records one. With no file, say that `large` matches the skill defaults.

- `large — xhigh reasoning`
- `medium — high reasoning`
- `small — medium reasoning`

**(b) Apply it.** Keep any role the user already pinned. Each role's default effort moves by the budget: `large` keeps it, `medium` lowers it one step, `small` two steps, on the ladder `xhigh` > `high` > `medium` > `low`. Effort here is a variant suffix such as `#high` when the route offers that variant. If a target combination is not offered, take the closest one at or below the target in the same family, and mark the role as needing a choice when there is none.

**(c) Show the roles and confirm.** Show every role with its model, marking any route that was not in the detected set as needing a choice. Then ask whether to accept as-is or change specific roles, offering the detected routes at or below the top effort plus `inherit-parent` and `auto`.

For a panel role the value is an array; the arena, interrogate, and other panel skills spawn one child per entry, alias entries included, passing that entry as `model`, so the array length sets the count. `arena cross-judge pool` is also an array, but arena runs one judge: it tries only entries from a vendor other than the parent's, in order, so order it by preference. `inherit-parent` or `auto` never judges. `swarm workers` is the default model for every worker unless a race or comparison assigns another model per arm.

### 4. Validate

Every real route must be in the detected set. `inherit-parent` and `auto` always pass. If a chosen route is not available, stop and ask again.

### 5. Write the file

Overwrite the whole file so re-runs stay idempotent. One line per role, plus the budget:

```json
{
  "budget": "large",
  "roles": {
    "feature, refactoring": "provider/model#variant",
    "bug-fix": "inherit-parent",
    "perf-issue": "inherit-parent",
    "hillclimb": "inherit-parent",
    "judgment and prose": "inherit-parent",
    "arena runners": ["provider/model", "provider/model"],
    "arena cross-judge pool": ["provider/model"],
    "swarm workers": "inherit-parent",
    "interrogate reviewers": ["provider/model", "provider/model"]
  }
}
```

Rules for the file:

- Every role in the example must be present, even when its value is `inherit-parent`.
- A single route is a string; a panel is an array of strings.
- Do not add keys the plugin does not know: unknown roles are reported at startup and ignored.
- Do not touch any other file. Agent definitions, commands and skills are registered by the plugin and must not be edited by hand.

### 6. Confirm

Tell the user the file was written and where. `pstack_spawn` reads it on the next delegation; the per-agent defaults apply after OpenCode reloads the plugin (a restart, or a fresh session after reload). Re-running this skill updates the file.

### 7. Offer a verification skill (optional)

Check whether the project has a way to drive the real app for proof (a `verify-*` skill, or an existing harness). If not, offer once: "want a project-local verification skill, so agents can drive the app the way a user does and prove changes work? I can generate one with /create-verification-skill." On yes, invoke it. On no, move on without pushing.

### 8. Offer a formal verification skill (optional)

Check whether the project already has a formal verification skill (a project skill that runs a model checker, a proof, or another verifier against the code). If not, offer once: "want a formal verification skill, so agents can prove a key property of your code holds in every case in scope, not only the cases tests reach? I can generate one with /create-formal-verification-skill." On yes, invoke it. On no, move on without pushing.
