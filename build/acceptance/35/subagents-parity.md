# Issue #35 acceptance evidence

Updated for issue #66 after aligning the restored `## Subagents` section with `pstack_spawn` and `pstack-harness`.

Upstream reference: `cursor/plugins` `pstack/skills/poteto-mode/SKILL.md` at `d618077ddf2fa8e8f35e0616b18c8692677a4efb`, section `## Subagents`.

Local target: `skills/poteto-mode/SKILL.md`, section `## Subagents`.

## Issue #66 corrections

- `background: true` is no longer called the default for every `pstack_spawn` call. The section says the call blocks and returns the child's report unless `background: true` is passed for parallel fan-out, matching `src/spawn.ts:37-40` and `skills/pstack-harness/SKILL.md:45`.
- The upstream `general-purpose` and `poteto-agent` agent names are gone from the local text. Only OpenCode `pstack_spawn` roles remain.
- Explicit `model` is described as an override. Omitting `model` resolves the role's configured route first, then the parent session model, matching `skills/pstack-harness/SKILL.md:51` and `src/spawn.ts:28-32`.
- `skills/interrogate/SKILL.md` now passes the selected `interrogate reviewers` route as `model` (omitted when the entry inherits), so the routed-skill claim holds for `interrogate` and `swarm`.
- Rows below quote the merged local text instead of labeling changed text as kept verbatim.

## Rule-by-rule comparison

| # | Upstream rule | Local sentence / mapping |
|---| --- | --- |
| 1 | Use `subagent_type: "poteto-agent"` for subagents spawned directly in a playbook step. | "use `pstack_spawn` with the role the work calls for (normally `role: "code"`)". |
| 2 | The `/poteto-mode` chat runs the playbook itself. | "The chat that receives `@poteto-mode` runs the playbook itself." Host entry renamed to `@poteto-mode`. |
| 3 | Routed skills (`interrogate`, `swarm`) set their own `subagent_type`; respect it. | "Routed workflow skills (`interrogate`, `swarm`) set their own `role` and `model`. Respect them." `interrogate` passes the selected `interrogate reviewers` route as `model` (omitted when the entry inherits); `swarm` passes the step 3 model (omitted when the seat inherits). |
| 4 | Defaults per call: background, agent mode (readonly strips MCP), file pointers not inlined, explicit model per role including workers. | "It blocks and returns the child's report unless you pass `background: true` for parallel fan-out"; role permissions (each `pstack-*` agent restricts tools by permission and keeps MCP access); file pointers, not inlined context; "omitting `model` uses the role's configured route first, then the parent session model, and an explicit `model` per role, `worker` included, overrides that route." |
| 5 | `/setup-pstack` writes per-role lines overriding defaults and routed skill role models. | "`/pstack-setup` writes the model file at the path resolved in [`pstack-harness`](../pstack-harness/SKILL.md#models), whose per-role entries override the defaults below and supply the role models to the routed skills (`arena`, `swarm`, `interrogate`)." |
| 6 | A role with no line keeps its default. | "A role with no entry keeps its default (upstream's default below; OpenCode has no default slug, so a missing file or entry inherits the parent model)." |
| 7 | `inherit-parent` / `auto` runs on the parent model by omitting `model`, because upstream's default agent had Opus 5.5. | "An entry of `inherit-parent` or `auto` runs the role on the parent model, so omit `model` and spawn the matching role, because OpenCode's agents have no pinned default model." No upstream agent name is mentioned. |
| 8 | Each code playbook reads its own role line; prose/judgment read `judgment and prose`; trivial mechanical edits read `swarm workers`. | "Each code playbook reads its own entry (`feature, refactoring`, `bug-fix`, `perf-issue`, or `hillclimb`), prose and judgment read `judgment and prose`, and trivial mechanical edits read `swarm workers`." Role keys replace the upstream role-line labels. |
| 9 | Rule with no `# defaults: 3` came from an older setup; honor it and tell user once per session to rerun setup. | "If the model file has no current schema marker (upstream's `# defaults: 3` line; in `pstack.models.json`, the current role keys and `budget` field), an older setup wrote it. Keep honoring its entries, and tell the user once per session to rerun `/pstack-setup`." |
| 10 | Defaults before configuration: Opus 5.5 xhigh fast; trivial edits Opus 5.5 high fast; panels Fable 5.2 high, Opus 5.5 high fast, Gemini 4 Neon xhigh. | Heading marks them configuration guidance with `provider/model#variant` routes in `pstack.models.json`; the three bullets keep the upstream defaults. |
| 11 | Fable 5.2 exception: only user named it or two Opus 5.5 xhigh runs of the same brief failed; say which; difficulty never qualifies. | "**Fable 5.2 is an exception.** It runs outside a panel only when the user named it for this task or two Opus 5.5 xhigh runs of the same brief failed its check. Say which. Difficulty alone never qualifies." |
| 12 | Match model to job: start from role line/default, keep family, set needed level. | "Start from the role's entry or default, keep its family, and set the level the job needs (`provider/model#variant`, where `#variant` is the reasoning level)." |
| 13 | `/setup-pstack` budget sets starting level. | "The `/pstack-setup` budget sets each role's starting level." |
| 14 | Panel seats keep their listed level. | "Panel seats keep their listed level." |
| 15 | Raise one step for hardest/subtlest, lower one for judgment, two or more for routine work; no role above xhigh. | "Raise any other role one step, up to xhigh, for the hardest or subtlest work, lower it one step for judgment, and two or more steps for routine work. No role runs above xhigh." |
| 16 | Opus 5.5 always runs its `-fast` slug. | "Opus 5.5 always runs its `-fast` route." |
| 17 | Verification always runs on the `swarm workers` model (Opus 5.5 high fast default). | "Verification always runs on the `swarm workers` model (role `worker`), Claude Opus 5.5 high with `-fast` by default." |
| 18 | Gemini seat runs at Gemini 4 Neon xhigh unless its line names another level. | "A Gemini seat runs at Gemini 4 Neon xhigh unless its entry names another level." |
| 19 | On rejected slug never pass it again; fall back role line/default, calling skill fallback, closest valid slug same family, omit `model`; say so. | "If `pstack_spawn` or the model file rejects a route, never pass it again. Fall back to the role's entry or default, then the calling skill's fallback, then the closest valid route of the same family, then omit `model`. Say so." |
| 20 | You own every subagent's work; review diff and write own summary; second opinion is same prompt on another vendor's model. | "You own every subagent's work. Review the diff and write your own summary. A second opinion is the same prompt on another vendor's model." |
| 21 | Fresh subagents by default; fresh gets original brief, later directives, prior report and branch; resume only for costly state. | "**Fresh subagents by default.** Give a fix round, a follow-up, a retry, or the next queue item to a fresh subagent with the original brief, every later directive, and the prior agent's report and branch. Resume an existing subagent only when the work needs state that lives in it and is costly to move: its checkout, its uncommitted changes, or a process it still runs." |

## Commands

```text
$ bash scripts/verify.sh

> opencode-pstack@0.2.0 typecheck
> tsc --noEmit

routing: 22 playbooks on disk, all named in poteto-mode
trigger: typescript-best-practices routed by path while all skills stay hidden
links: 79 relative link(s) resolve
help examples: 25 @skill reference(s) resolve
agent skill paths: 2 agent file(s) reject relative ../skills/... paths
commands: 44 registered slash reference(s), 0 invalid
subagents: spawn defaults and restored rules match pstack_spawn
model paths: 2 default-path mention(s), each explaining env overrides
port: 0 occurrence(s) in 0 file(s), baseline 0 entr(ies); selftest caught 7
checked 61 skill(s) in E:\Temp\opencode\worktrees\pstack-issue-66\skills
ok
```

```text
$ node scripts/port-lint.mjs
---
0 entr(ies), 0 occurrence(s)
```
