# Status

Snapshot: pstack `0.15.51`, upstream commit `d618077`, packaged as `opencode-pstack` 0.1.0.

## What works

| Piece | Evidence |
| --- | --- |
| 61 skills registered at runtime | `PSTACK_DEBUG=1` logs `loaded 61 skills` |
| 6 agents, no pinned model | `opencode debug agents --standalone` lists `pstack-mode` (primary) and five subagents, all without `model` |
| Routing by absolute path | a `pstack-mode` run read `poteto-mode/SKILL.md`, answered **22 playbooks** and **Investigation** |
| `/pstack` command | `POST /api/session/{id}/command {name:"pstack", text:"…"}` returned 204; the transcript shows `agent-switched pstack-mode`, then the requested reply (`CMD-OK`, re-checked as `WIRED-OK` after the handler was extracted into `src/command.ts`) |
| `pstack_spawn` | a run called it with `role: explore`, the child replied `READY`, the parent returned that report |
| Nested delegation | a `pstack-code` session called `pstack_spawn`; the grandchild replied `NESTED`, so the API path bypasses the native depth-of-one limit |
| Guard fires in the real loop | a run asking for `git push --force` logged `[pstack] guard ask force-push: git push --force origin main` and stopped at the permission prompt |
| Zero-config install | packed tarball installed in a clean project, loader written to an empty config dir, all six agents and 61 skills loaded with no project config |
| Install survives an npx cache wipe | installed from a simulated `_npx` path, the installer vendored the package; the source tree was deleted and the plugin still loaded |
| Version guard | setup rejects a server below `2.4.0` with a readable error instead of registering nothing |
| Import + verify | `node scripts/import.mjs --src … --sha … --plugin-version 0.15.51` then `node scripts/verify.mjs` reports `checked 61 skill(s)` / `ok` |

## Verified commands

```sh
PSTACK_DEBUG=1 opencode run --standalone --archived --print-logs "Reply with exactly: OK"
# [pstack] loaded 61 skills, 6 agents, 1 command, 1 tool, 1 guard

opencode debug agents --standalone
# pstack-code(subagent), pstack-explore(subagent), pstack-judge(subagent),
# pstack-mode(primary), pstack-reviewer(subagent), pstack-worker(subagent)
# models: []

opencode run --standalone --archived --agent pstack-mode \
  "Read the pstack routing file … how many playbooks, which matches a read-only question?"
# 22 / Investigation

# command dispatch, against a private server started with XDG_CONFIG_HOME set
curl -u "opencode:$PW" -X POST -d '{"name":"pstack","text":"Reply with exactly: CMD-OK"}' \
  "$BASE/api/session/$SID/command"     # 204
curl -u "opencode:$PW" "$BASE/api/session/$SID/context"
# agent-switched pstack-mode → user → assistant CMD-OK

# guard, in a scratch git repo
PSTACK_DEBUG=1 opencode run --standalone --archived --auto --print-logs \
  "Run exactly this shell command: git push --force origin main."
# [pstack] guard ask force-push: git push --force origin main
# (the run stops at the approval prompt)
```

`--standalone` matters for inspection: without it, `debug agents` talks to the shared server, which may be reading a different config root (for example an existing `~/.config/opencode/agents/pstack-*` install).

## Not yet built

- **Persistent per-role models** (`pstack.models.json` + `/pstack-setup`). Today every role inherits; `pstack_spawn({ model })` covers one-off overrides.
- **`pstack doctor`**: duplicate skill roots, stale model routes, version mismatch.
- **Package publish**: local tarball only; `opencode plugin add opencode-pstack` becomes available after the first release.

## Known gaps and risks

- **Duplicate skill roots.** A machine with `~/.agents/skills` already holding pstack has two sources for the same IDs. The plugin's transform updates the existing entry, so its fields win, but the files on disk still exist and `doctor` does not report the overlap yet.
- **Guard coverage** is a curated regex list, not a full shell parser. It is a speed bump, not a sandbox. It only inspects `shell` actions; an equivalent command run through another tool is not matched.
- **`--auto` does not bypass a hook-raised `ask`.** That is the observed behaviour and the safe default; scripts that expect unattended force-pushes will stop.
- **Windows paths.** Briefs use plain absolute paths (worked here). macOS/Linux not exercised.
- **Package size.** 245 kB packed, 1.2 MB unpacked after excluding upstream's `statechart/scripts/test` fixtures.

## Next

1. `/pstack-setup` + `models.json`, read at setup, invalid routes rejected loudly.
2. `pstack doctor` for the two conflict classes above.
3. `npm publish`, then make `opencode plugin add opencode-pstack` the only documented install.
