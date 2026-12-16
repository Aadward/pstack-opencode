# Status

Snapshot: pstack `0.15.51`, upstream commit `d618077`, packaged as `opencode-pstack` 0.2.0.

## What works

| Piece | Evidence |
| --- | --- |
| 61 skills registered at runtime | `PSTACK_DEBUG=1` logs `loaded 61 skills`, all hidden from automatic model selection and including the `pstack-harness` binding; `@poteto-mode` loads the mode explicitly |
| TypeScript skill trigger | `poteto-mode` routes `.ts`/`.tsx` work to `../typescript-best-practices/SKILL.md` while all 61 skills stay hidden (`autoinvoke: false`); `pstack-harness` documents OpenCode's missing `paths` frontmatter and the manual path entry; `verify.mjs` asserts the route and limitation |
| 7 agents, no pinned model by default | `opencode debug agents --standalone` lists `pstack-mode` (primary) and six subagents, all without `model` |
| poteto-agent prompt | `pstack-code`, `pstack-judge`, `pstack-worker`, `pstack-explore`, and `pstack-reviewer` run `agents/poteto-agent.md` as instructions; `pstack_spawn` prepends the absolute `poteto-mode/SKILL.md` path and the read-in-full requirement to every non-`comment` kickoff |
| Routing by absolute path | a `pstack-mode` run read `poteto-mode/SKILL.md`, answered **22 playbooks** and **Investigation** |
| `pstack-harness` binding | `poteto-mode` names `../pstack-harness/SKILL.md`; `verify.mjs` asserts the file exists, names all six roles and `pstack_spawn`, covers `@poteto-mode` outside `pstack-mode`, model-file resolution, background delegation, the subagent `question` denial sentence, the required entries under `What this harness does not have`, and resolves every relative link under `skills/` |
| Entry skill removed | `skills/pstack` is absent; every skill registers with `autoinvoke: false`, and `verify.mjs` fails if `skills/pstack`, `VISIBLE`, `entrySkillBody`, `ENTRY_ID`, or an inline `editor.add({ id: "pstack", ... })` injection returns |
| Role permissions enforced | `verify.mjs` asserts every `pstack-*` subagent denies `question`, and `pstack-reviewer` / `pstack-comment` deny `edit`; `pstack.json` skill count must match `skills/` |
| `/pstack` command | `POST /api/session/{id}/command {name:"pstack", text:"…"}` returned 204; the transcript shows `agent-switched pstack-mode`, then the requested reply |
| `/pstack-setup` command | handler test: `switch pstack-mode`, then one prompt naming the setup skill path and the models file, with the user's extra note appended |
| `pstack_spawn` | a run called it with `role: explore`, the child replied `READY`, the parent returned that report; `verify.mjs` and the session-scope acceptance check keep it hidden outside `pstack-mode`/`pstack-*` and sessions that explicitly loaded `@poteto-mode` |
| Per-role models from a file | with a temp `pstack.models.json`, `debug agents` showed `pstack-code` and `pstack-reviewer` on `opencode-go/deepseek-v4.1-flash`; unset roles stayed `null` (inherit) |
| Invalid model route is loud | startup log: `[pstack] doctor: models: bug-fix: "opencode-go/not-a-real-model" is not a route this session offers; the role inherits instead` |
| Model table reaches the router | `pstack-mode` instructions end with the validated role table, naming the routes this session actually offers |
| `opencode-pstack doctor` | checks package (61/22), the `pstack-harness` file, loader target, vendored drift, competing skill roots, agent files, model routes against `opencode models`, OpenCode >= 2.4.0; `ok` / `warn` / `fail` lines, non-zero on failure |
| Duplicate skill root detected | `doctor` reported `~/.agents/skills also defines 60 pstack skill(s)`; the plugin's own startup audit reported the same after load |
| Nested delegation | a `pstack-code` session called `pstack_spawn`; the grandchild replied `NESTED`, so the API path bypasses the native depth-of-one limit |
| Guard fires in the real loop | a run asking for `git push --force` logged `[pstack] guard ask force-push: …` and stopped at the permission prompt |
| Zero-config install | packed tarball installed in a clean project, loader written to an empty config dir, all seven agents and 61 skills loaded with no project config |
| Install survives an npx cache wipe | installed from a simulated `_npx` path, the installer vendored the package; the source tree was deleted and the plugin still loaded |
| Version guard | setup rejects a server below `2.4.0` with a readable error instead of registering nothing |
| Port gate | `node scripts/verify.mjs` reports `port: 0 occurrence(s)`, runs `port-lint --selftest` first, and exits non-zero if Cursor wording returns |
| `pstack_transcript` | reads this session, a child by id, or the session list; the six transcript skills call it instead of parsing jsonl |

## Verified commands

```sh
PSTACK_DEBUG=1 opencode run --standalone --archived --print-logs "Reply with exactly: OK"
# [pstack] doctor: <model problems, if any>
# [pstack] loaded 61 skills, 7 agents, 2 commands, 2 tools, 1 guard
# [pstack] models: none, every role inherits | 4 role(s) from …/pstack.models.json

opencode debug agents --standalone
# pstack-code(subagent), pstack-comment(subagent), pstack-explore(subagent),
# pstack-judge(subagent), pstack-mode(primary), pstack-reviewer(subagent),
# pstack-worker(subagent)
# models: [] on a clean install; the file pins only the roles it names

opencode-pstack doctor
# ok    package: 61 skills, 22 playbooks (pstack 0.15.51 @ d618077)
# ok    loader: … -> …/src/index.ts
# warn  …/.agents/skills also defines 60 pstack skill(s) (…); OpenCode keeps that copy
# ok    opencode: 2.4.2
```

## Known gaps and risks

- **Duplicate skill roots change the winner.** OpenCode loads skill files after plugin transforms, so a skill that already exists on disk keeps its own path and body; the plugin's copy loses for that id. `doctor` and the startup audit name the overlap. Delete the old copy (`~/.agents/skills`, `~/.config/opencode/skills`) to use this package's text. `/pstack` is unaffected because that id exists only here, and routing always reads this package's absolute paths. The `pstack-mode` instructions name the absolute `pstack-harness` path too, so an older `pstack-harness` copy cannot change the binding a run follows.
- **Agent-level model defaults need a reload.** `pstack_spawn` re-reads the models file per call, but `pstack-*` agents take `model:` when the plugin loads. After `/pstack-setup`, the next delegation uses the new routes immediately; the agents catch up on restart.
- **Guard coverage** is a curated regex list, not a full shell parser. It is a speed bump, not a sandbox. It only inspects `shell` actions; an equivalent command run through another tool is not matched.
- **`--auto` does not bypass a hook-raised `ask`.** That is the observed behaviour and the safe default; scripts that expect unattended force-pushes will stop.
- **Windows paths.** Briefs use plain absolute paths (worked here). macOS/Linux not exercised.
- **Package size.** 245 kB packed, 1.2 MB unpacked after excluding upstream's `statechart/scripts/test` fixtures.

## Next

1. `npm publish`, then make `opencode plugin add opencode-pstack` the only documented install.
2. macOS/Linux install pass.
3. Optional: an npm-level `postinstall` that runs `doctor` once and prints the duplicate-root warning.
