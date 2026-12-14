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

- **65 skills** registered at runtime: the 60 upstream skills, the `pstack` entry, the `pstack-harness` OpenCode binding, and the vendored `deslop`, `control-ui`, and `control-cli` skills. The 22 playbooks, 24 principles, and situational skills (`arena`, `swarm`, `interrogate`, `architect`, `how`, `why`, `recall`, `statechart`, …) are all there. Only the `pstack` entry is visible to model selection; the rest are reached by path, exactly as upstream routes them.
- **`pstack-harness` binding**: the one page `poteto-mode` reads before delegating. It maps `Task`, `readonly`, `AskQuestion`, the todolist, `/loop`, and the model rule onto `pstack_spawn`, the six role agents, `question`, and the OpenCode tools, so a run does not have to improvise the mapping.
- **`deslop`**: the `cursor-team-kit` skill that strips AI slop from the branch diff before commit, carried verbatim (MIT). `poteto-mode` runs it before review.
- **`control-ui` / `control-cli`**: the `cursor-team-kit` harness skills for driving a browser or terminal locally, carried verbatim (MIT). They reuse the project's Playwright/Cypress/tmux tooling instead of adding dependencies.
- **7 agents**: `pstack-mode` (primary) plus `pstack-code`, `pstack-judge`, `pstack-worker`, `pstack-explore` (denies edit and shell), `pstack-reviewer` (cannot spawn), and `pstack-comment` (the comment-sicko persona for `no-comments`).
- **`pstack_spawn` tool**: delegate to a role with an optional per-call model. OpenCode normally picks a model per agent, not per call; this restores the Cursor behaviour. Omit `model` to use the role's configured route, then the parent session model.
- **Optional `/pstack-setup`**: one JSON file assigns a model per role. Unset roles inherit. Nothing breaks if you never run it.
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
[pstack] loaded 65 skills, 7 agents, 2 commands, 1 tool, 1 guard
[pstack] models: none, every role inherits
```

Then check `opencode debug agents` lists `pstack-mode` and the six roles, none with a `model` field.

For the filesystem side — loader target, competing skill roots, model routes, OpenCode version — run:

```sh
opencode-pstack doctor
```

It prints one `ok` / `warn` / `fail` line per check and exits non-zero on a failure.

## Per-role models

Out of the box every role inherits the session model, including `pstack_spawn`. Two ways to change that:

- One call: `pstack_spawn({ role: "judge", model: "anthropic/claude-sonnet-5-5#high", brief: "..." })`. An invalid route fails loudly.
- Persistently: run `/pstack-setup`, which detects the routes this install offers and writes one file, `~/.config/opencode/pstack.models.json` (`$XDG_CONFIG_HOME/opencode/…`, or `PSTACK_MODELS_FILE`). `/pstack-setup` is optional; nothing else depends on it.

```json
{
  "budget": "large",
  "roles": {
    "feature, refactoring": "anthropic/claude-sonnet-5-5#high",
    "bug-fix": "inherit-parent",
    "perf-issue": "inherit-parent",
    "hillclimb": "inherit-parent",
    "judgment and prose": "openai/gpt-5-5#high",
    "arena runners": ["anthropic/claude-sonnet-5-5#high", "google/gemini-4-pro#high"],
    "arena cross-judge pool": ["openai/gpt-5-5#high"],
    "swarm workers": "inherit-parent",
    "interrogate reviewers": ["openai/gpt-5-5#high", "google/gemini-4-pro#high"]
  }
}
```

The plugin validates every route against the models the session actually offers. A route that is not available is reported at startup and that role inherits instead; it is never silently swapped. `pstack_spawn` re-reads the file on every call, so a setup change applies to the next delegation without a restart. Agent-level defaults pick up the file when the plugin loads.

## Duplicate skill roots

If pstack is also installed from an older skill-only port (for example `~/.agents/skills` or `~/.config/opencode/skills`), OpenCode sees two definitions for the same id and keeps the one loaded from disk — the plugin's copy does not win. `opencode-pstack doctor` and the startup log both name the overlap; remove the other copy to get this package's version. Routing still reads this package's files by absolute path, and `/pstack` is unaffected because that id exists only here. The `pstack-mode` instructions also name this package's `pstack-harness` by absolute path, so delegation keeps the correct binding even when the `pstack-harness` id itself resolves to the older copy.


## What does not port

- **Cursor Automations and the `benny` pack**: no hosted scheduler or webhook receiver. Rebuild with cron + `opencode run` if you need it.
- **Bugbot**: no equivalent service. Treat its GitHub comments as ordinary review threads via `gh`.
- **Cloud agents / Project workers**: use `git worktree` and local parallel sessions.
- **Custom Modes' one-keystroke pinning**: `pstack-mode` keeps the rules in context, but switching agents is a heavier action than Option/Alt+Enter.

The skill text is this repository's own. It started as a copy of upstream pstack and was then ported line by line to OpenCode, so it no longer matches upstream byte for byte; `pstack.json` records which commit it started from. The non-pstack skills under `extras/` are carried verbatim from `cursor-team-kit`. See [`docs/pstack-opencode-port.md`](docs/pstack-opencode-port.md) for the full matrix.

## Maintainers

```sh
node scripts/verify.mjs              # contract, routing, and port checks
node bin/init.mjs                    # reinstall the loader
```

`skills/` is the source of truth: edit it directly. `scripts/port-lint.mjs` fails the build if Cursor-specific wording comes back, so a change that reintroduces a Cursor mechanism needs the port, not a raised threshold. `pstack.json` records the upstream commit this fork started from, the plugin version, and the skills from other plugins (`extras`, with `extraSources`).

Syncing upstream is a manual port, not a script: read the diff between the recorded commit and the new one, and apply what you want by hand.

## License

MIT. pstack is © 2026 Lauren Tan. This port keeps the license and adds no restrictions.
