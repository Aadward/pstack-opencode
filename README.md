# opencode-pstack

[pstack](https://github.com/cursor/plugins/tree/main/pstack) by Lauren Tan, packaged for OpenCode. Install once, then say what you want to do. No model table, no agent files, no skill copying, no config editing.

```sh
opencode plugin add opencode-pstack     # after the package is published
```

or, for a local checkout or tarball:

```sh
npm i -g opencode-pstack
opencode-pstack
```

`opencode-pstack` writes one loader into `~/.config/opencode/plugins/`, which OpenCode auto-loads. Run through `npx`, the package lives in npm's cache, so the installer copies it into the config directory instead of pointing at a path that can be cleared. `--vendor` forces that copy. Remove everything with `opencode-pstack --uninstall`.

Then, in any project:

```
/pstack fix the retry loop in src/queue.ts
```

or select the **pstack-mode** agent and type normally, or mention `@pstack` in a thread.

## What you get

- **61 skills** registered at runtime: the 22 playbooks, 24 principles, and the situational skills (`arena`, `swarm`, `interrogate`, `architect`, `how`, `why`, `recall`, `statechart`, …). Only the `pstack` entry is visible to model selection; the rest are reached by path, exactly as upstream routes them.
- **6 agents**: `pstack-mode` (primary) plus `pstack-code`, `pstack-judge`, `pstack-worker`, `pstack-explore` (denies edit and shell), `pstack-reviewer` (cannot spawn).
- **`pstack_spawn` tool**: delegate to a role with an optional per-call model. OpenCode normally picks a model per agent, not per call; this restores the Cursor behaviour. Omit `model` to inherit the parent session model.
- **An autonomy guard**: `git push --force`, deploys, `rm -rf /`-class deletes, and outward messages (`gh pr comment`, `npm publish`) are upgraded to `ask`. Nothing else is interrupted.
- **Scripts unchanged**: `watch-pr`, `worktree-audit.sh`, `bootstrap.ts`, `log.sh`, the statechart renderer, and the verification-skill generators.

## Defaults (why there is nothing to configure)

| Setting | Default |
| --- | --- |
| Model per role | omitted, so every role inherits the session model |
| `pstack-mode` | does not change the session model when selected |
| Permission guard | on, four irreversible classes only |
| Multi-model panels | one role per seat on the inherited model; the report says so |
| `default_agent` | untouched |
| Worktrees, background loops | off unless you ask |

Nothing is written to your home directory except the loader. Delete it and the plugin, skills, agents and commands all disappear.

## Install without the CLI

Add the package to the `plugins` array in `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["opencode-pstack"]
}
```

Either mechanism loads the same package. The CLI just avoids editing JSONC.

## Verify it loaded

```sh
PSTACK_DEBUG=1 opencode run --standalone --archived "Reply with exactly: OK"
```

Expected, in the logs:

```
[pstack] loaded 61 skills, 6 agents, 1 command, 1 tool, 1 guard
```

Then check `opencode debug agents` lists `pstack-mode` and the five roles, none with a `model` field.

## Per-role models

Today every role inherits. To pin one, call `pstack_spawn` with an explicit route:

```
pstack_spawn({ role: "judge", model: "anthropic/claude-sonnet-5-5#high", brief: "..." })
```

Use a route `opencode models` lists. An invalid route fails loudly; it is never silently swapped.

A persistent per-role table (the Cursor `pstack-models.mdc` equivalent) is the next step and is not in this build.

## What does not port

- **Cursor Automations and the `benny` pack**: no hosted scheduler or webhook receiver. Rebuild with cron + `opencode run` if you need it.
- **Bugbot**: no equivalent service. Treat its GitHub comments as ordinary review threads via `gh`.
- **Cloud agents / Project workers**: use `git worktree` and local parallel sessions.
- **Custom Modes' one-keystroke pinning**: `pstack-mode` keeps the rules in context, but switching agents is a heavier action than Option/Alt+Enter.

Everything else is upstream text, unedited. See [`docs/pstack-opencode-port.md`](docs/pstack-opencode-port.md) for the full matrix.

## Maintainers

```sh
node scripts/import.mjs --ref main   # re-import upstream, re-apply overrides
node scripts/verify.mjs              # contract + routing check
node bin/init.mjs                    # reinstall the loader
```

`pstack.json` records the upstream commit, plugin version, dropped Cursor-only frontmatter keys, and the files that carry hand edits. Never hand-edit `skills/`; put the edit in `overrides/skills/` so the next import keeps it.

## License

MIT. pstack is © 2026 Lauren Tan. This port keeps the license and adds no restrictions.
