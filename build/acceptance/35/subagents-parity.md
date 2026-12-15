# Issue #35 acceptance evidence

Upstream reference: `cursor/plugins` `pstack/skills/poteto-mode/SKILL.md` at `d618077ddf2fa8e8f35e0616b18c8692677a4efb`, section `## Subagents`.

Local target: `skills/poteto-mode/SKILL.md`, section `## Subagents`.

## Rule-by-rule comparison

| # | Upstream rule | Local sentence / mapping |
|---| --- | --- |
| 1 | Use `subagent_type: "poteto-agent"` for subagents spawned directly in a playbook step. | Use `pstack_spawn` with the role the work calls for (normally `role: "code"`). |
| 2 | The `/poteto-mode` chat runs the playbook itself. | Kept verbatim. |
| 3 | Routed skills (`interrogate`, `swarm`) set their own `subagent_type`; respect it. | Routed skills set their own `role` and `model`; respect them. |
| 4 | Defaults per call: background, agent mode (readonly strips MCP), file pointers not inlined, explicit model per role including workers. | `pstack_spawn` defaults: `background: true`, role permissions (each `pstack-*` agent restricts tools by permission and keeps MCP access), file pointers, explicit `model` per role including `worker`. |
| 5 | `/setup-pstack` writes per-role lines overriding defaults and routed skill role models. | `/pstack-setup` writes the model file at the path resolved in `pstack-harness#models`, with per-role entries overriding defaults and routed skills. |
| 6 | A role with no line keeps its default. | Kept, noting OpenCode has no default slug so a missing file or entry inherits the parent model. |
| 7 | `inherit-parent` / `auto` runs on the parent model by omitting `model`, because upstream's default agent had Opus 5.5. | Kept with OpenCode's role spawn instead of upstream's general-purpose agent, because OpenCode agents have no pinned default model. |
| 8 | Each code playbook reads its own role line; prose/judgment read `judgment and prose`; trivial mechanical edits read `swarm workers`. | Kept verbatim with entries. |
| 9 | Rule with no `# defaults: 3` came from an older setup; honor it and tell user once per session to rerun setup. | Kept with the OpenCode schema marker equivalent (`budget` and current role keys) and `/pstack-setup`. |
| 10 | Defaults before configuration: Opus 5.5 xhigh fast; trivial edits Opus 5.5 high fast; panels Fable 5.2 high, Opus 5.5 high fast, Gemini 4 Neon xhigh. | All three bullets kept as configurable guidance, marked "OpenCode has no default slug", with `provider/model#variant` routes in `pstack.models.json`. |
| 11 | Fable 5.2 exception: only user named it or two Opus 5.5 xhigh runs of the same brief failed; say which; difficulty never qualifies. | Kept verbatim. |
| 12 | Match model to job: start from role line/default, keep family, set needed level. | Kept with `provider/model#variant` reasoning-level mapping. |
| 13 | `/setup-pstack` budget sets starting level. | Kept with `/pstack-setup`. |
| 14 | Panel seats keep their listed level. | Kept verbatim. |
| 15 | Raise one step for hardest/subtlest, lower one for judgment, two or more for routine work; no role above xhigh. | Kept verbatim. |
| 16 | Opus 5.5 always runs its `-fast` slug. | Opus 5.5 always runs its `-fast` route. |
| 17 | Verification always runs on the `swarm workers` model (Opus 5.5 high fast default). | Kept, with role `worker` and default name preserved. |
| 18 | Gemini seat runs at Gemini 4 Neon xhigh unless its line names another level. | Kept with entry. |
| 19 | On rejected slug never pass it again; fall back role line/default, calling skill fallback, closest valid slug same family, omit `model`; say so. | Kept with `pstack_spawn` / model file route rejection and route wording. |
| 20 | You own every subagent's work; review diff and write own summary; second opinion is same prompt on another vendor's model. | Kept verbatim. |
| 21 | Fresh subagents by default; fresh gets original brief, later directives, prior report and branch; resume only for costly state. | Kept verbatim. |

## Commands

```text
$ bash scripts/verify.sh
> opencode-pstack@0.2.0 typecheck
> tsc --noEmit
routing: 22 playbooks on disk, all named in poteto-mode
trigger: typescript-best-practices routed by path while all skills stay hidden
links: 77 relative link(s) resolve
help examples: 25 @skill reference(s) resolve
model paths: 2 default-path mention(s), each explaining env overrides
port: 0 occurrence(s) in 0 file(s), baseline 0 entr(ies); selftest caught 3
checked 61 skill(s) in E:\Temp\opencode\pstack-wt\issue-35\skills
ok
```

```text
$ node scripts/port-lint.mjs
---
0 entr(ies), 0 occurrence(s)
```
