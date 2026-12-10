# Cursor `pstack` plugin — complete capability and architecture research

**Snapshot:** `cursor/plugins` @ `d618077ddf2fa8e8f35e0616b18c8692677a4efb` (2026-12-10), pstack `version 0.15.51`, MIT, author Lauren Tan ("poteto").
**Method:** the GitHub contents API for `pstack/` was enumerated recursively (787 tree entries, no truncation), the full repository tarball was extracted, and every non-fixture file was read. Cursor host mechanisms were checked against Cursor's docs and against the repository's own manifest schema.
**Sources of record:**
- Tree: `https://api.github.com/repos/cursor/plugins/git/trees/main?recursive=1`
- Files: `https://raw.githubusercontent.com/cursor/plugins/main/pstack/<path>` (each claim below links the exact raw file)
- Manifest schema: [`schemas/plugin.schema.json`](https://raw.githubusercontent.com/cursor/plugins/main/schemas/plugin.schema.json)
- Cursor docs: [plugins](https://cursor.com/docs/plugins), [hooks](https://cursor.com/docs/agent/hooks), [skills](https://cursor.com/docs/skills), [subagents](https://cursor.com/docs/agent/subagents), [commands](https://cursor.com/docs/agent/commands)

> Note: the pages served under `cursor.com/docs` at retrieval time render the product name inconsistently ("Grok Build" in prose, `cursor.com` in URLs). Facts below are attributed to those URLs, and every pstack-side claim is independently grounded in a raw file link.

---

## 1. What pstack is

pstack is a **skill-and-agent-only plugin**: a large set of `SKILL.md` prompt packages plus two subagent definitions, wrapped in an optional automation pack. It ships **no executable commands, no hooks, no rules, and no MCP servers**. Everything a user invokes is a *skill* surfaced as a slash command (`/poteto-mode`, `/arena`, …), and the "machinery" is either (a) instructions telling the host agent which model and subagent to spawn, or (b) a small number of TypeScript/Bash scripts a skill points at.

The design centre is `/poteto-mode`, a router that matches a task to one of 22 playbooks, copies the playbook steps into the host's todo list, and calls the other skills as steps fire. Model choice is delegated to a user-level Cursor rule written by `/setup-pstack`; parallelism is delegated to the host's `Task`/subagent tool with per-role models.

- [`README.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/README.md) — positioning, skill catalogue, playbook table, principles table, install.
- [`skills/poteto-mode/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/SKILL.md) — the orchestrator.

---

## 2. Manifest, packaging, distribution

### 2.1 Two manifests, on purpose

pstack ships both plugin formats side by side.

| File | Format | What it declares |
|---|---|---|
| [`pstack/plugin.json`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/plugin.json) | [Agent Plugins](https://agent-plugins.org) 1.0.0 (`$schema: https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`) | `name: pstack`, `version: 0.15.51`, description, `author`, `homepage`, `repository`, `license`, `keywords`. **No component paths** — skills are discovered by convention at `skills/`. |
| [`pstack/.cursor-plugin/plugin.json`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/.cursor-plugin/plugin.json) | Cursor plugin manifest | The above plus `displayName`, `logo: assets/logo.png`, `category: developer-tools`, `tags`, and explicit component roots: `"skills": "./skills/"`, `"agents": "./agents/"`. |

Both manifests carry the same version. The Cursor manifest is the richer one; the root manifest exists so the same tree installs as a portable Agent Plugin (this is what the Claude Code harness consumes).

The repository's JSON Schema for Cursor manifests lists the full set of optional component fields a plugin *may* declare — `commands`, `agents`, `skills`, `rules`, `hooks`, `mcpServers`, `variables`, plus `minClientVersions` — see [`schemas/plugin.schema.json`](https://raw.githubusercontent.com/cursor/plugins/main/schemas/plugin.schema.json). **pstack uses only `skills` and `agents`.**

### 2.2 Component surface actually used

| Plugin component | Present in pstack? | Evidence |
|---|---|---|
| Skills | Yes — 60 directories with `SKILL.md` (36 command skills + 24 principle skills) | [`skills/`](https://github.com/cursor/plugins/tree/main/pstack/skills) |
| Agents (subagents) | Yes — 2 | [`agents/poteto-agent.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/agents/poteto-agent.md), [`agents/comment-sicko.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/agents/comment-sicko.md) |
| Commands (`commands/`) | **No** — no directory, no manifest field | top-level tree; manifest has no `commands` key |
| Rules (`rules/*.mdc`) | **No** — nothing shipped; a rule is *written into the user's home* at setup time | [`skills/setup-pstack/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/setup-pstack/SKILL.md) |
| Hooks (`hooks.json`) | **No** — no hooks file, no `hooks` key | manifest; no `hooks/` path |
| MCP servers | **No** — no `mcp.json`, no `mcpServers` key | manifest |

So: **zero hook events, zero hook payloads, zero command files**. Slash commands exist because every skill is invocable as `/name`; they are not `commands/*.md`.

### 2.3 Marketplace entry

`cursor/plugins` is itself a marketplace: [`.cursor-plugin/marketplace.json`](https://raw.githubusercontent.com/cursor/plugins/main/.cursor-plugin/marketplace.json) declares marketplace `cursor-plugins` (owner Cursor, `plugins@cursor.com`) and lists `pstack` with `"source": "pstack"` and the long description string. pstack is therefore distributed as a **git repository subtree**, indexed by Cursor and re-served by Claude Code's plugin marketplace.

### 2.4 Install

- Cursor: `/add-plugin pstack` ([`README.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/README.md), [`docs/guide/01-setup.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/docs/guide/01-setup.md)).
- Claude Code: `claude /plugin marketplace add cursor/plugins` then `/plugin install pstack@cursor-plugins`. Because Claude Code prefixes plugin commands, `/poteto-mode` becomes `/pstack:poteto-mode` (same README).

---

## 3. Repository inventory

Top level of `pstack/`:

```
pstack/
├── plugin.json                     # Agent Plugins manifest
├── .cursor-plugin/plugin.json      # Cursor manifest
├── .gitignore                      # node_modules/, .DS_Store, *.log
├── LICENSE                         # MIT
├── README.md                       # 293-line user manual
├── assets/logo.png
├── agents/                         # 2 subagent definitions
├── automations/benny/              # dormant automation pack (17 files)
├── docs/                           # guide (10 pages + images) + harness adapter
└── skills/                         # 60 skill directories
```

### 3.1 Root files

| Path | Purpose |
|---|---|
| `plugin.json` | Portable Agent Plugins manifest (skills discovered by convention). |
| `.cursor-plugin/plugin.json` | Cursor manifest; declares `skills/` and `agents/` roots, logo, category, tags. |
| `README.md` | Install, two-step getting started, 22-playbook table, 60-skill table, 24-principle table, "not shipped here" list, automation pointer. |
| `LICENSE` | MIT. |
| `assets/logo.png` | 361 KB marketplace logo. |
| `.gitignore` | Ignores `node_modules/`, `.DS_Store`, `*.log` (skill scripts install deps in place). |

### 3.2 `agents/`

| File | Frontmatter | Role |
|---|---|---|
| [`poteto-agent.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/agents/poteto-agent.md) | `name: poteto-agent`, `description`, `is_background: true`, `model: claude-opus-5-5-xhigh-fast` | Default delegate for every subagent a playbook spawns directly. Body instructs it to read `poteto-mode/SKILL.md` in full (including the inline principles index) before work, to use the absolute path its parent supplies, or else to search `~/.cursor/plugins/` for `skills/poteto-mode/SKILL.md` and pick the copy with the highest `.cursor-plugin/plugin.json` `version`. |
| [`comment-sicko.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/agents/comment-sicko.md) | `name`, `description` only (no model, no `is_background`) | Read-only comment hater used by `/no-comments`. Enumerates the only survivable comment classes (licence headers, externally forced behaviour, `prettier-ignore`, public API contracts, issue/RFC links), marks refactor targets `MUST KILL`, never edits code, reports touched files + deletion count + skips. |

`poteto-agent`'s `model:` line is a **Cursor model slug**, and `is_background: true` is a Cursor-specific frontmatter field (mapped away in the Claude Code adapter).

### 3.3 `skills/` — 36 command skills

All 60 skills carry `disable-model-invocation: true`, i.e. they are manual slash invocations, not auto-selected. Most carry only `name` + `description`; [`poteto-mode`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/SKILL.md) additionally carries Cursor presentation frontmatter `icon: crown`, `color: yellow`.

| Skill | Invoke | What it does | Depends on |
|---|---|---|---|
| `poteto-mode` | `/poteto-mode` | Router/operating mode: playbook selection, todo list, subagent + model policy, prose style. | All playbooks, `worker.md`, `poteto-agent`, `poteto-mode/scripts/*` |
| `poteto-help` | `/poteto-help` | Guided triage of "which skill/playbook/principle fits", returns a prompt to type; never starts work. | `references/prompting.md`, `references/recipes.md` |
| `setup-pstack` | `/setup-pstack` | Detect models, pick a reasoning budget, write `~/.cursor/rules/pstack-models.mdc`; offer verification-skill generation. | Rules injection, `AskQuestion`, `create-verification-skill`, `create-formal-verification-skill` |
| `in-your-own-words` | `/in-your-own-words` | Play back the user's goal and problem before starting. | — |
| `sharpen` | `/sharpen` | Deepen (not enlarge) a prompt before sending; hands back a rewritten prompt; does not do the task. | — |
| `reframe` | `/reframe` | Name what the user is building: 8–12 expert terms, neighbouring-field analogies, rewrite. | — |
| `how` | `/how` | Read-only subsystem walkthrough (runtime flow, ownership, layering). | `Task` with `readonly: true` |
| `why` | `/why` | Answer from the record (commits, PR discussion), cite authors, mark inference. | `generalPurpose` investigators |
| `teach` | `/teach` | Runs `how` + `why` and weaves one plain explanation with diagrams. | `how`, `why` |
| `recall` | `/recall` | Rebuild recent working context from transcripts + shared record into a capsule brief. | `~/.cursor/projects/<slug>/agent-transcripts/`, MCP sources, `gh`, `git` |
| `ketchup` | `/ketchup` | Catch-up on this chat since the last user message, with decisions waiting on the user. | — |
| `ketchup-video` | `/ketchup-video` | Same catch-up as a short subtitled slide video. | — |
| `blast-radius` | `/blast-radius` | What else a small change could break, with the "safe because" fact proven by running code. | `interrogate`-style fan-out |
| `architect` | `/architect` | Sketch two shapes (types, signatures, boundaries) before code; stay in the loop. | `arena` for large designs |
| `arena` | `/arena` | N parallel candidates on one prompt → cross-judge → pick base → graft → verify. | `arena runners` / `arena cross-judge pool` roles, `Task`, worktrees |
| `swarm` | `/swarm` | Fan out N workers over slices/races → aggregate → one report. | `swarm workers` role, `Task` with `environment: "cloud"` |
| `interrogate` | `/interrogate` | Multi-model adversarial review; only findings proven by a run survive. | `interrogate reviewers` role, `arena` phases |
| `automate-me` | `/automate-me` | Mine transcripts + interview → draft/update a personal `<handle>-mode` skill. | transcripts, `AskQuestion`, built-in `create-skill`, `unslop` |
| `make-bot-ui` | `/make-bot-ui` | Build a page whose buttons wake a Grok Bot through a Cursor Automations webhook; sender key stays server-side; Tailscale. | `update_state`, `SendToUser`, `api2.cursor.sh/automations/webhook/<id>` |
| `reflect` | `/reflect` | Mine the active transcript for durable learnings, route each to a concrete skill edit. | transcript path |
| `correct` | `/correct` | Mine history for repeated mistake classes; fix at the highest enforcing level (architecture → types → lint → test → docs). | transcript/history |
| `no-prose` | `/no-prose` | Replace enforceable prose with code/types/lints/tests, delete dead prose, blinded ablation. | — |
| `no-comments` | `/no-comments` | Spawn Comment Sicko, fix accepted findings, offer structural encodings. | `comment-sicko` subagent |
| `tdd` | `/tdd` | Failing test first, then fix; only when the local test path is cheap. | — |
| `benchmark-checklist` | `/benchmark-checklist` | Vet a measured number (limiter, tuning, errors, repeats, relevance). | — |
| `statechart` | `/statechart` | Check a TLA+ model with TLC or a Lean 4 proof, render Mermaid/DOT/report, shortest bug paths. | `scripts/statechart.ts` + TLC/mise/Java or Lean 4 |
| `show-me-your-work` | `/show-me-your-work` | Keep a TSV decision trail (`ts/phase/decision/why/evidence/result`). | `scripts/log.sh`, `references/decision-log-template.tsv` |
| `figure-it-out` | `/figure-it-out` | Design an auditable playbook when nothing narrower fits; hypothesis loop + decision log. | `show-me-your-work`, `architect`, `arena` |
| `create-verification-skill` | `/create-verification-skill` | Generate a project-local `verify-<app>` skill (launch/doctor/drive/evidence/cleanup) + feature map. | writes `.cursor/skills/verify-<app>/` |
| `maintain-verification-skill` | `/maintain-verification-skill` | Source sweep + one live pass, at most one PR of proven corrections. | verify skill |
| `create-formal-verification-skill` | `/create-formal-verification-skill` | Generate a project-local formal-verification skill for races/retries/parsers/unsafe code. | TLA+/Lean/other verifier |
| `maintain-formal-verification-skill` | `/maintain-formal-verification-skill` | Re-align a formal model with changed code; classify each failure as drift or bug. | formal skill |
| `unslop` | `/unslop` | Strip AI tells from writing. | — |
| `bro` | `/bro` | Restate the last message in plain human language. | — |
| `technical-writing` | `/technical-writing` | Layered doc standard (Diátaxis + Google dev style + STE + Global English). | — |
| `typescript-best-practices` | `/typescript-best-practices` | Grounds type-system discipline in TS syntax. | `references/patterns.md` |

### 3.4 `skills/` — 24 principle skills

One rule per file, named `principle-<title>`; all indexed inline inside `poteto-mode` so the orchestrator can cite them without loading files, and navigable as leaves when applied. Groups: core (10), architecture (6), verification (5), delegation (2), meta (1).

Core: `laziness-protocol`, `foundational-thinking`, `redesign-from-first-principles`, `attack-the-premise`, `subtract-before-you-add`, `minimize-reader-load`, `outcome-oriented-execution`, `experience-first`, `exhaust-the-design-space`, `build-the-lever`.
Architecture: `model-the-domain`, `boundary-discipline`, `type-system-discipline`, `make-operations-idempotent`, `migrate-callers-then-delete-legacy-apis`, `separate-before-serializing-shared-state`.
Verification: `prove-it-works`, `fix-root-causes`, `sequence-verifiable-units`, `test-behavior-not-implementation`, `explain-the-number`.
Delegation: `guard-the-context-window`, `never-block-on-the-human`.
Meta: `encode-lessons-in-structure`.

Sources: [`README.md` principles table](https://raw.githubusercontent.com/cursor/plugins/main/pstack/README.md), one directory per principle under [`skills/`](https://github.com/cursor/plugins/tree/main/pstack/skills).

### 3.5 `skills/poteto-mode/` internals

| Path | Purpose |
|---|---|
| `SKILL.md` | Orchestrator rules (110 lines): non-negotiables, inline principles index, autonomy, subagent/model policy, reply style, playbook routing. |
| `worker.md` | 11-line contract prepended (by path reference) to every spawned worker: operator ownership, "no gates above the brief", stop only for irreversible actions, PR title `type(scope): subject`, PR body ≤40 lines with `Why / What changed / Scope / Tradeoffs / Blast Radius / Verification`. |
| `playbooks/*.md` (22) | Step lists copied verbatim into the todo list. |
| `references/bugbot-triage.md` | How to judge Bugbot comments (classify, skip conditions, escalation). |
| `scripts/bootstrap.ts` | Idempotent dependency installer (see §7.3). |
| `scripts/package.json`, `scripts/bun.lock` | Bun project: `commander@14.0.0`, `bun-types`, `typescript`; `test` = `bun test watch-pr`; `typecheck` = strict `tsc`. |
| `scripts/watch-pr/` | TypeScript PR/stack watcher: `watch-pr` (bun shim), `cli.ts`, `github.ts` (26 KB), `policy.ts` (25 KB), `render.ts`, `types.ts`, plus tests (`cli.test.ts`, `github.test.ts`, `policy.test.ts`, `fakes.test-helper.ts`). |
| `scripts/worktree-audit.sh` | Read-only worktree prune audit (134 lines). |

### 3.6 The 22 playbooks

| Playbook | For |
|---|---|
| `investigation` | Read-only question: how does X work, why built this way. |
| `bug-fix` | Reproduce, root-cause, fix with runtime evidence. |
| `perf-issue` | Trace measured slowness, improve against a baseline. |
| `hillclimb` | Sustained metric improvement: frozen harness, one hypothesis per iteration, keep/revert, one commit per win. |
| `runtime-forensics` | Diagnose a live symptom (leak, idle CPU, glitch) from instrumentation. |
| `trace-forensics` | Diagnose a captured profile (cpuprofile, trace, spindump, heap snapshot). |
| `feature` | New/changed behaviour built from a named data shape. |
| `refactoring` | Behaviour-preserving structural change. |
| `prototype` | Throwaway sketch to settle a design or empirical fork. |
| `visual-parity` | Pixel-exact UI equivalence, image-diff to zero. |
| `authoring-a-skill` | Writing/editing a `SKILL.md`. |
| `eval` | Blinded test of how a skill/prompt change affects behaviour. |
| `babysit` | Drive a PR or stack to merge-ready: conflicts, threads, CI, Bugbot triage. |
| `shipping` | Verify each PR independently, land the contiguous verified run bottom-up. |
| `autonomous-run` | Drive a long task to a completion predicate without stopping (`/loop`). |
| `autopilot-full` | One owner per PR, swarm verification of each code-ready head, merge. |
| `autopilot-stack` | Same without merging; stack only on a PR it builds on. |
| `session-pickup` | Resume/take over a prior agent's in-flight work. |
| `pause-safely` | Suspend cleanly for later resumption. |
| `multi-phase-plan` | Work spanning phases or stacked PRs. |
| `worktree-cleanup` | Reclaim disk: worktree audit, simulator cleanup, safety gates. |
| `opening-a-pr` | Open a ready PR from small ordered commits, conventional title, briefing body; run at the end of every other playbook. |

Source: [`README.md` playbook table](https://raw.githubusercontent.com/cursor/plugins/main/pstack/README.md) and [`playbooks/`](https://github.com/cursor/plugins/tree/main/pstack/skills/poteto-mode/playbooks).

### 3.7 `automations/benny/` (17 files)

Dormant pack, deliberately not registered as skills: `FOR_AGENTS.md` (agent-facing install intent), `README.md`, `skills/setup-benny/SKILL.md`, `skills/triage-issue-reports/SKILL.md` + `references/routing.example.md`, `skills/reproduce-and-fix-issues/SKILL.md` + `references/{control-adapter,feature-map.example,verify-existing-fix}.md`, `templates/{configuration.example.yaml,triage-automation-prompt.md,reproduce-automation-prompt.md}`.

### 3.8 `docs/`

- `docs/guide/` — 10 numbered pages (`01-setup` … `10-recipes-and-pitfalls`) + `README.md` + 6 images. Teaching material, not configuration.
- `docs/harness/claude-code.md` — the Cursor→Claude Code mapping table (see §6.4).

---

## 4. The orchestrator: `/poteto-mode`

Source: [`skills/poteto-mode/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/SKILL.md).

**Frontmatter:** `name: poteto-mode`, description, `disable-model-invocation: true`, `icon: crown`, `color: yellow`.

**On invocation it:**

1. Restates the user's goal and the smallest change that meets it, then proceeds.
2. Matches the task to a playbook, opens at `playbooks/<title>.md`, and copies those steps verbatim into the host todo-list tool before doing work.
3. Runs other skills as steps fire (`architect`, `swarm`, `arena`, `interrogate`, `unslop`, `technical-writing`, `benchmark-checklist`, `no-comments`, principles…).
4. Spawns subagents with `subagent_type: "poteto-agent"`, `run_in_background: true`, agent mode (not readonly, because readonly strips MCP), file pointers instead of inlined context, and an explicit per-role model.
5. Ends with an unslopped reply, naming the principle behind each consequential decision.

**Non-negotiables embedded in the file** (these are the actual routing table): name the data shape before code; `architect` across a function boundary; `swarm` for fan-out; `arena` for bake-offs; `interrogate` for contested design; `unslop` for all prose; `technical-writing` for docs/PRs/commits; `/deslop` and `control-ui`/`control-cli` from the separate `cursor-team-kit` plugin; `benchmark-checklist` for any measured number; `babysit` (not Cursor's built-in autopilot) for PR status; `shipping` for landing a stack; `show-me-your-work` for long/unattended runs.

**Autonomy policy:** reversible work and external actions proceed without asking; irreversible writes (force-push to shared branches, deploys, data deletion, customer messages) always pause; "don't stop / going to bed / run until done / be fully autonomous" override; disagreement is explicitly allowed.

**Subagent policy (verbatim mechanics):**

- Chat that received `/poteto-mode` owns the playbook and todos; delegates are `poteto-agent` (or whatever a routed skill sets).
- Defaults for every `Task` call: `run_in_background: true`, agent mode, file pointers, explicit model.
- Fresh subagents by default; resume only when state (checkout, uncommitted work, running process) lives in the old one.
- "You own every subagent's work. Review the diff and write your own summary."
- Model fallback ladder: role line → skill default → closest valid slug of the same family → omit `model`, and say so.

**Worker contract** ([`worker.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/worker.md)): every spawned agent's kickoff must begin `Read <path>/worker.md before anything else.`; the bar in the brief is the whole bar; stop only for a failing run at the head or a real user-visible bug; never call a tool that shows a human a question; PRs open ready, never draft.

---

## 5. Notable multi-agent skills in detail

### 5.1 `/arena` — [`skills/arena/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/arena/SKILL.md)

Six phases, each a todo entry: **Frame → Fan out → Cross-judge → Pick → Graft → Verify**.

- Frame: one identical prompt per candidate is the contract; derive a 3–6 criterion rubric; pick runners from the `arena runners` role line (default `claude-fable-5-2-high`, `claude-opus-5-5-high-fast`, `gemini-4-neon-xhigh`); give each candidate its own git worktree (or `/tmp/arena-<slug>/candidate-<n>/`).
- Fan out: N subagents in one message with `run_in_background: true`; each returns artifact + rationale listing rejected alternatives.
- Cross-judge: one readonly judge from `arena cross-judge pool`, never from the parent's vendor (Fable counts as Claude). Families are matched by prefix, longest match wins, after stripping a leading `cursor-`.
- Pick: read every candidate end to end, score criterion by criterion.
- Graft: port one or two ideas per loser by hand; convergence means ship the consensus; wild divergence means reframe and rerun.
- Verify: normal proof standard.

### 5.2 `/swarm` — [`skills/swarm/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/swarm/SKILL.md)

**Frame → Fan out → Aggregate → Report.** Declares a done predicate and a shape (partition slices, race N on one brief, or mixed) plus a race rule (`first pass` / `rank all` / `best-of`). Workers spawn as `subagent_type: generalPurpose` with `environment: "cloud"`, `run_in_background: true`, `cloud_base_branch` when they must start from a pushed branch, and `environment: "local"` only when they need the user's machine. Reports are `PASS` / `ISSUES` / `BLOCKED` with evidence; a result missing its named SHAs/method is dropped and respawned once, then recorded as a gap (a gap is not a pass).

### 5.3 `/interrogate` — [`skills/interrogate/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/interrogate/SKILL.md)

Reuses arena Phase A steps 3–4 and Phase B, substituting the `interrogate reviewers` role line and spawning adversaries as `generalPurpose`. Each adversary gets a "break this change" brief that requires a *run* (failing test, repro script, command output) and forbids unproven findings. Verification reruns each command; arena Phases C/D/E are skipped because every verified finding survives.

### 5.4 `/hillclimb` — [`skills/poteto-mode/playbooks/hillclimb.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/playbooks/hillclimb.md)

Ground workload → build and *freeze* a sensitive measurement harness (vetted by `benchmark-checklist`, printing error count and work count) → open a `decision.tsv` trail → one hypothesis per iteration on the configured `hillclimb` model → measure before/after + regression gate → keep only wins past noise, revert otherwise → one commit per accepted fix (`git add <files>`, never `-A`) → stop at a predicate that pairs a target with a minimum attempt count → `opening-a-pr`.

### 5.5 `/shipping` and `/autopilot-full`

Sources: [`shipping.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/playbooks/shipping.md), [`autopilot-full.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/playbooks/autopilot-full.md).

- Forge resolution: `gh` by default; if `command -v origin` succeeds and Origin can resolve the repo, use `origin pr`; never require Graphite.
- Verifiers are **Cursor cloud agents** that drive the real artifact via a control skill (`control-ui`/`control-cli` from `cursor-team-kit`) and post `PASS` / `PASS+NOTES` / `FAIL` on the PR. Only a non-author's verdict counts; green CI and bot approval are not verdicts.
- Shipping lands only the contiguous verified run from the bottom; verdicts are patch-scoped and re-checked with `git patch-id`; the stack is watched with `scripts/watch-pr/watch-pr --queued-stack --stack-prs <bottom..top>` under `/loop` until `COMPLETE`.
- Autopilot-full adds one *owner* cloud agent per PR, a single full swarm at the code-ready head, `/loop 1h` root auditing, stuck-agent detection by side effects and a `stuck-after` runtime, and a countersign rule for any gate loosening.

---

## 6. Model and role configuration

### 6.1 Where it lives

`/setup-pstack` writes an **always-applied Cursor rule** at `~/.cursor/rules/pstack-models.mdc`:

```
---
description: pstack per-role model choices (overrides skill defaults)
alwaysApply: true
---
# pstack model configuration. One line per role. Delete a line to fall back to the skill default.
# `inherit-parent` or `auto` as a value: the role runs on the parent chat model (omit Task `model` and spawn `generalPurpose`). Alias entries in a panel list still count toward its fan-out.
# defaults: 3
# budget: large (xhigh)
feature, refactoring: claude-opus-5-5-xhigh-fast
bug-fix: claude-opus-5-5-xhigh-fast
perf-issue: claude-opus-5-5-xhigh-fast
hillclimb: claude-opus-5-5-xhigh-fast
judgment and prose: claude-opus-5-5-xhigh-fast
arena runners: claude-fable-5-2-high, claude-opus-5-5-high-fast, gemini-4-neon-xhigh
arena cross-judge pool: claude-opus-5-5-high-fast, gemini-4-neon-xhigh
swarm workers: claude-opus-5-5-high-fast
interrogate reviewers: claude-fable-5-2-high, claude-opus-5-5-high-fast, gemini-4-neon-xhigh
```

Schema, in prose:

- Frontmatter: `description` + `alwaysApply: true` (Cursor rule injection).
- Comment header: `# defaults: <n>` (schema/version marker), `# budget: <label> (<effort>)`.
- One line per **role**: `<role>[, <role>]: <model-slug> | <comma-separated slug list> | inherit-parent | auto`.
- Absent line ⇒ skill default. Delete a line to unpin.
- Panel roles take a **list**; list length sets fan-out.

### 6.2 Roles

| Role | Consumed by | Default |
|---|---|---|
| `feature, refactoring` | feature/refactoring playbooks | `claude-opus-5-5-xhigh-fast` |
| `bug-fix` | bug-fix playbook | `claude-opus-5-5-xhigh-fast` |
| `perf-issue` | perf playbook | `claude-opus-5-5-xhigh-fast` |
| `hillclimb` | hillclimb playbook | `claude-opus-5-5-xhigh-fast` |
| `judgment and prose` | prose/judgment delegates | `claude-opus-5-5-xhigh-fast` |
| `arena runners` | `/arena` candidates | fable 5.2 high, opus 5.5 high-fast, gemini 4 neon xhigh |
| `arena cross-judge pool` | `/arena` single judge | opus 5.5 high-fast, gemini 4 neon xhigh |
| `swarm workers` | `/swarm` workers, **all verification**, trivial mechanical edits | `claude-opus-5-5-high-fast` |
| `interrogate reviewers` | `/interrogate` adversaries | fable 5.2 high, opus 5.5 high-fast, gemini 4 neon xhigh |

Retired role names that `/setup-pstack` drops from old rules: `hardest tasks`, `architect runners`, `reflect tooling`, `why investigators`.

### 6.3 Slug grammar, budget ladder, fallbacks

- Slug shape: `claude-<family>-<version>-<effort>[-fast]` (e.g. `claude-opus-5-5-xhigh-fast`), plus `gemini-4-neon-<effort>` and `claude-fable-5-2-<effort>`.
- Effort ladder: `xhigh` > `high` > `medium` > `low`. **No role runs above `xhigh`.** Opus 5.5 always uses the `-fast` suffix; Fable 5.2 and Gemini never do; Gemini 4 Neon tops out at `xhigh` with no `max`/`fast`.
- Budget labels: `large — xhigh reasoning`, `medium — high reasoning`, `small — medium reasoning`; medium lowers each role one step, small two.
- Aliases `inherit-parent` and `auto` mean "omit `model` and spawn `generalPurpose` so the delegate inherits the chat model" (the Auto-user story). Panel lists still count alias entries toward fan-out.
- Fable 5.2 is exceptional: outside a panel it may only run when the user names it or two Opus 5.5 xhigh runs of the same brief failed their check; difficulty alone never qualifies.
- On slug rejection, never retry it: fall back role → skill default → same-family nearest → omit `model`.

Search/replace: the setup skill is also a **migration engine** — it recognises old Gemini defaults (`gemini-4-neon-high` or any non-`neon` `gemini-4-*` in a panel role becomes `gemini-4-neon-xhigh`), an old `# budget: unlimited` (becomes `large`), old `grok-*` slugs (become `claude-opus-5-5-high-fast`), one-Fable+one-Opus+one-Gemini judge pools, and drops retired roles. It rewrites the whole file so re-runs are idempotent, and tells the user what it replaced.

Sources: [`skills/setup-pstack/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/setup-pstack/SKILL.md), [`skills/poteto-mode/SKILL.md` Subagents section](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/SKILL.md).

### 6.4 Claude Code mapping (same config, different host)

[`docs/harness/claude-code.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/docs/harness/claude-code.md) is a per-session translation table: `Task`→`Agent`, `AskQuestion`→`AskUserQuestion`, todolist→`TodoWrite`, `generalPurpose`→`general-purpose`, `poteto-agent`/`comment-sicko`→`pstack:`-prefixed, `readonly: true`→`Explore`, `readonly: false`→`general-purpose`, `environment: "cloud"`→`isolation: "worktree"`, `run_in_background`→omit, `resume`→new agent with pasted result, `file_attachments`→list paths in the brief. Model slugs collapse to `model: opus|sonnet|haiku|fable` + `effort`, non-Claude slugs drop `model`. The rule moves to `~/.claude/rules/pstack-models.md` (no frontmatter), role values become `<model> <effort>`. Transcripts map to `~/.claude/projects/<slug>/<session>.jsonl`. Cursor-only features (Automations, Bugbot, cloud agents, built-in PR tool) are skipped with a fixed one-line note.

---

## 7. Scripted machinery

pstack has **no hooks**. Its executable surface is four script bundles plus two repo-root generators/validators.

### 7.1 `watch-pr` — PR / stack watcher

Files: [`watch-pr/watch-pr`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/scripts/watch-pr/watch-pr) (bun shim calling `bootstrap.ts` then `cli.ts`), `cli.ts`, `github.ts`, `policy.ts`, `render.ts`, `types.ts`, tests, `tsconfig.json`.

- **Invocation:** `scripts/watch-pr/watch-pr [--owner --repo --pr <n> | --stack | --queued-stack --stack-prs n,n,…] [--interval 60] [--sweep-interval 300] [--timeout 0] [--max-query-errors 5] [--status-only] [--allow-draft] [--pretty]`.
- **Modes:** `single`, `stack` (connected open stack discovered from the PR), `queued-stack` (frozen bottom-to-top list supplied by the operator).
- **Behaviour:** resolves owner/repo/PR from flags or from the current branch; polls GitHub; emits **NDJSON** while polling and a final verdict with an exit code; `--pretty` renders human text; `--status-only` prints one table and exits 0; usage errors exit 64.
- **Subprocess:** imports `spawn` from `node:child_process` ([`github.ts` L1](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/scripts/watch-pr/github.ts)) and shells out to the GitHub CLI (`gh pr checks`, `gh pr view`, PR list JSON), with an `origin` CLI fallback in the audit script.
- **Consumers:** `shipping.md` step 5, `autopilot-full.md`, `babysit`.

### 7.2 `worktree-audit.sh` — read-only disk reclamation audit

[`scripts/worktree-audit.sh`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/scripts/worktree-audit.sh), 134 lines, `set -u`, no deletions.

- Usage `worktree-audit.sh [-b|--base <ref>] [repo-path]`; base defaults to `origin/HEAD` → `origin/main` → `origin/master`, best-effort `git fetch` first.
- Columns: `SIZE AGE MERGED DIRTY REMOTE PR LAST_CHAT BUCKET WORKTREE`; buckets `hold-wip`, `hold-open-pr`, `verify-recent-chat`, `safe`, `review`.
- External deps: `git`, `du`, `stat`/`date` (GNU vs BSD branch), `jq`, optional `origin` CLI else `gh`, `rg` for transcript search.
- Cursor coupling: reads `~/.cursor/projects/<slug>/agent-transcripts` where `<slug>` is the main worktree path with `/` → `-`, to find the newest chat that touched each worktree.

### 7.3 `bootstrap.ts` — idempotent tool install

[`scripts/bootstrap.ts`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/scripts/bootstrap.ts): hashes `package.json` + `bun.lock` (SHA-256), compares with `node_modules/.poteto-mode-tools-install-key`, and if stale runs `Bun.spawnSync(process.execPath, ["install","--frozen-lockfile"])` then **re-executes the current process**. Throws if `commander` is still absent.

### 7.4 `show-me-your-work/scripts/log.sh`

[`log.sh`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/show-me-your-work/scripts/log.sh): appends a TSV row (`ts phase decision why evidence result`), creates the header once, strips tabs/newlines/CR, and **prefixes cells starting with `=`, `+`, `-`, `@` with `'`** to prevent spreadsheet formula injection. Note it creates the header only when the file is missing or empty, and uses `>>` deliberately so a failed `-s` test on a network mount costs a stray header rather than data.

### 7.5 `statechart` — TLA+ / Lean 4 charting toolchain

[`skills/statechart/scripts/`](https://github.com/cursor/plugins/tree/main/pstack/skills/statechart/scripts) is the only large program in the plugin (~500 fixture files, TypeScript pipeline).

- Entry: `scripts/statechart` → `statechart.ts`; runs on Node 22.18–22.x, Node ≥23.6, Bun ≥1.1.5, or Deno ≥2.0 (native Windows requires `node --disable-warning=ExperimentalWarning`).
- TLA+ mode: `statechart SPEC.tla [--config FILE] [--view FILE] [--out DIR]`; first run installs **TLC and Java via mise** and needs network.
- Lean 4 mode: `statechart FILE.lean THEOREM [--view FILE] [--tactics] [--out DIR]`; requires Lean pinned to **v4.34.1** (`LEAN_SYSROOT` → `lean`/`lake` on `PATH` → mise `http:lean`), runs `lake setup-file` (writes `.lake/`), unsafe declarations and non-theorems exit 2.
- Architecture: `frontends/` (config, dot, marks, messages, spec, trace, value, verdict, view) → `passes/` (annotate, label, lift, loop-check, paths, reach, region-check, regions) → `backends/` (cfg, mermaid, plain-text, report); parallel `lean/` subtree with `Extract.lean`, its own `passes/` (attribute, blocks, budget, check, contract, fold, inline, mark, reduce, trust, view-lemmas), `backends/` (lemma-chart, mermaid, proof-chart, report), `pipeline.ts`, `run.ts`, `toolchain.ts`; tests include `chart.test.ts`, `cli.test.ts`, `config-fuzz.test.ts`, `corpus.test.ts`, `differential.test.ts`, `lean-*.test.ts` with TLA+ and Lean corpus fixtures.

### 7.6 Repo-root generators/validators (outside `pstack/`, but they govern pstack)

- [`scripts/generate-pstack-harness-trees.mjs`](https://raw.githubusercontent.com/cursor/plugins/main/scripts/generate-pstack-harness-trees.mjs) — generates `harness/pstack/claude-code/` from `pstack/skills`, `pstack/agents`, `pstack/docs/guide`, `pstack/docs/harness/claude-code.md`, `pstack/README.md`, `LICENSE`, `plugin.json`; classifies each skill by which Cursor names it uses and injects a line pointing at the adapter ("In Claude Code, read the Claude Code adapter once per session…"). The generated tree deliberately sits outside `pstack/` so Cursor does not install it twice.
- [`scripts/check-pstack-docs.mjs`](https://raw.githubusercontent.com/cursor/plugins/main/scripts/check-pstack-docs.mjs) — lints README/guide against the tree: slash commands, links/anchors, README tables, skill/principle/playbook counts, model identifiers; exits 1 on drift. It maintains an allowlist of host commands (`add-plugin`, `autopilot`, `create-skill`, `in-cloud`, `loop`, `plugin`).
- `scripts/validate-plugins.mjs`, `scripts/check-new-plugin-pr.mjs` — repository-wide plugin validation.

---

## 8. Automation pack: benny (Cursor Automations only)

Sources: [`automations/benny/FOR_AGENTS.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/automations/benny/FOR_AGENTS.md), [`README.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/automations/benny/README.md), [`skills/setup-benny/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/automations/benny/skills/setup-benny/SKILL.md), [`templates/configuration.example.yaml`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/automations/benny/templates/configuration.example.yaml), [`templates/triage-automation-prompt.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/automations/benny/templates/triage-automation-prompt.md), [`templates/reproduce-automation-prompt.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/automations/benny/templates/reproduce-automation-prompt.md).

**Two Cursor Automations in one Slack issue channel:**

1. **Triage** — triggered by a new top-level Slack report; reads thread + attachments; classifies bug / performance / feature / question / reroute; traces likely owning layer; searches the tracker for duplicates; creates a ticket only for a clear net-new bug; posts exactly one thread reply ending in `[benny:bug]`, `[benny:performance]`, or `[benny:other]` (optionally `tracker=<url>`). Never posts a root message.
2. **Reproduce & fix** — waits for a trusted triage marker in the same thread; requires a configured **control adapter** and feature map; reproduces the exact discriminating symptom **twice through the real UI**; verifies existing PRs/commits instead of competing with them; after a confirmed repro attempts one bounded root-cause fix, uses TDD when cheap, smokes the blast radius, opens a **draft** PR only after before/after proof.

**Safety invariants (both):** immutable channel + root-thread coordinates; preflight the source parent before every post; the coordinator is the only Slack poster; every child prompt must forbid `SendSlackMessage`, `PostToSlack`, `chat.postMessage` and all Slack writes; children are read-only; fail closed on missing config/control adapter/feature map; draft PRs only.

**Install flow:** point Cursor at `FOR_AGENTS.md` → merge the pack into `<repo>/.cursor/automations/benny/` (preserving destination-only files) → merge `{"plugins":{"pstack":{"enabled":true}}}` into the repo's `.cursor/settings.json` → verify pstack's shared skills (`why`, `tdd`, `unslop`, six named principles) resolve **from project scope in a fresh agent** → commit → create the two automations with the built-in `/automate` skill, once each, paraphrasing the templates.

**Configuration schema** (`configuration.example.yaml`, `schema_version: 1`): `automations.triage_name/reproduce_name`; `slack.*` (channel ids, triage identity, named actions, `prefer_cursor_actions`, optional bot token env, `allow_source_root_posts: false`, `allow_worker_slack_writes: false`); `repository.*` (url, default branch, draft PR action, URL format, `draft_only: true`); `tracker.*` (type, adapter skill, team/project, labels, status, `source_link_title`, `require_compensation_action`); `routing.*`; `control.*` (skill name, feature map path, environment, artifact dir/retention); `verdict_markers.*`; `status_emoji.*`; `budgets.*` (poll 45 s, verdict wait 45 m, triage follow-up 10 m, triage total 30 m, repro 60 m, rejection window 10 m, fix 90 m, ops follow-up 45 m); `models.*` (triage, reproduce, code, media_review).

---

## 9. Cursor-host-specific dependencies (exhaustive)

pstack is a pure prompt/skill plugin, so its host dependencies are *conventions the host must implement*. Each row names where the dependency appears.

| # | Mechanism | Where it appears | What pstack relies on |
|---|---|---|---|
| 1 | **Cursor plugin manifest** `.cursor-plugin/plugin.json` | [`pstack/.cursor-plugin/plugin.json`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/.cursor-plugin/plugin.json) | Fields `name`, `displayName`, `version`, `description`, `author`, `homepage`, `repository`, `license`, `logo`, `keywords`, `category`, `tags`, `skills`, `agents`. Repo schema documents the extra optional `commands`, `rules`, `hooks`, `mcpServers`, `variables`, `minClientVersions` ([`schemas/plugin.schema.json`](https://raw.githubusercontent.com/cursor/plugins/main/schemas/plugin.schema.json)). |
| 2 | **Agent Plugins manifest** `plugin.json` | [`pstack/plugin.json`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/plugin.json) | `$schema: https://agent-plugins.org/schemas/1.0.0/plugin.schema.json`; component paths omitted so the portable format discovers `skills/`. |
| 3 | **Marketplace** `.cursor-plugin/marketplace.json` | [`repo root`](https://raw.githubusercontent.com/cursor/plugins/main/.cursor-plugin/marketplace.json) | `name: cursor-plugins`, owner, `plugins[]` entries with `name`/`source`/`description`; `/add-plugin` and `/plugin install pstack@cursor-plugins`. |
| 4 | **Skill frontmatter** | every `SKILL.md` | `name`, `description`, `disable-model-invocation: true` on all 60 skills; `icon: crown` and `color: yellow` on `poteto-mode` only — Cursor-specific presentation fields. |
| 5 | **Agent frontmatter** | [`agents/poteto-agent.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/agents/poteto-agent.md) | `is_background: true` and a Cursor `model:` slug (`claude-opus-5-5-xhigh-fast`). `comment-sicko` omits both. |
| 6 | **Slash invocation / Custom Modes** | [`README.md` "usage"](https://raw.githubusercontent.com/cursor/plugins/main/pstack/README.md), [`docs/guide/01-setup.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/docs/guide/01-setup.md) | Pick from the `/` menu; Option/Alt+Enter turns a skill into a persistent Custom Mode (Agents Window + CLI); plain Enter attaches for one message. |
| 7 | **`Task` subagent tool + per-role `model`** | `poteto-mode` §Subagents; `arena`; `swarm`; `interrogate`; `how`; `recall`; `no-comments` | `subagent_type: "poteto-agent"` / `"comment-sicko"` / `generalPurpose`, `model`, `run_in_background: true`, file pointers. |
| 8 | **Subagent flags** | same files, catalogued in [`docs/harness/claude-code.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/docs/harness/claude-code.md) | `readonly: true|false` (readonly strips MCP), `environment: "cloud"|"local"`, `cloud_base_branch`, `resume`, `file_attachments`. |
| 9 | **Background subagents** | `poteto-mode` (`run_in_background: true`), `arena` Phase B, `swarm` Phase B | Spawn all N in one message; rely on background completion/notification; the orchestrator drains them. |
| 10 | **Cursor cloud agents** | [`swarm/SKILL.md` L27](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/swarm/SKILL.md), [`shipping.md` L5](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/playbooks/shipping.md), [`autopilot-full.md` L8](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/playbooks/autopilot-full.md) | `environment: "cloud"` gives each worker its own machine/worktree; verifiers and PR owners are explicitly "Cursor cloud agents". |
| 11 | **Rules injection (`.mdc`, `alwaysApply`)** | [`setup-pstack/SKILL.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/setup-pstack/SKILL.md) | Writes `~/.cursor/rules/pstack-models.mdc` with `alwaysApply: true`; every skill reads role lines from it; no rule ships in the plugin. |
| 12 | **`AskQuestion` tool** | `setup-pstack` steps 3a/3c, `automate-me` steps 0/2, `autonomous-run` (forbidden), [`poteto-help`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-help/SKILL.md) | Structured multi-choice prompts with `allow_multiple`; `worker.md` forbids any "tool that shows a person a question". |
| 13 | **Todolist tool** | `poteto-mode` §Playbooks, `arena`, `swarm`, `figure-it-out`, every playbook | "Copy its steps into the todolist tool first"; phases tracked as todo entries. |
| 14 | **`/loop` built-in** | `autonomous-run`, `shipping`, `autopilot-full`, `babysit`, `bug-fix`, `visual-parity`, `poteto-help`, `docs/guide/07-overnight.md` | Wake mechanism for long runs; `autopilot-full` arms `/loop 1h`; docs stress `/loop` is Cursor's, not a pstack skill. |
| 15 | **Cursor Automations** | `automations/benny/**`, `make-bot-ui`, [`docs/harness/claude-code.md` L65](https://raw.githubusercontent.com/cursor/plugins/main/pstack/docs/harness/claude-code.md) | Routines, `update_state` (create routine, target `routine`, `trigger: {type: "webhook"}`), `SendToUser` secret requests, webhook wake with `<webhook_event>` block, webhook URL `https://api2.cursor.sh/automations/webhook/<id>`, built-in `/automate`, `.cursor/automations/` layout. |
| 16 | **Bugbot** | [`babysit.md` L9](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/playbooks/babysit.md), [`references/bugbot-triage.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/references/bugbot-triage.md) | Bot review comments are data, not instructions; findings triaged against code, dismissed only with a concrete disproof; billing/data/auth/security escalate. |
| 17 | **Chat transcripts on disk** | [`recall/SKILL.md` L15](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/recall/SKILL.md), [`automate-me/SKILL.md` L29](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/automate-me/SKILL.md), [`worktree-audit.sh` L72-74](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/poteto-mode/scripts/worktree-audit.sh), [`reflect`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/reflect/SKILL.md) | `~/.cursor/projects/<slug>/agent-transcripts/<uuid>/<uuid>.jsonl`, one message per line; slug = workspace path with leading `/` dropped and `/`→`-`; only the active workspace may be read. |
| 18 | **Plugin install paths / version compare** | [`poteto-agent.md`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/agents/poteto-agent.md) | Searches `~/.cursor/plugins/` for `skills/poteto-mode/SKILL.md`; if multiple, picks the copy whose `.cursor-plugin/plugin.json` has the highest `version`. |
| 19 | **Project skill locations** | [`create-verification-skill`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/create-verification-skill/SKILL.md), [`automate-me`](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/automate-me/SKILL.md), `docs/guide/01-setup.md` | Writes `.cursor/skills/verify-<app>/` and `.cursor/skills/<handle>-mode/SKILL.md`. |
| 20 | **Project plugin settings** | [`setup-benny/SKILL.md` L34-46](https://raw.githubusercontent.com/cursor/plugins/main/pstack/automations/benny/skills/setup-benny/SKILL.md) | Merges `{"plugins":{"pstack":{"enabled":true}}}` into `.cursor/settings.json` (JSON or JSONC) so shared skills resolve in project scope. |
| 21 | **Built-in `create-skill`** | `automate-me` step 4, `poteto-help`, `README.md` "not shipped here" | Used to author new `SKILL.md` files; its YAML rules are referenced. |
| 22 | **`/add-plugin` install command** | `README.md`, `docs/guide/01-setup.md` | `/add-plugin pstack`. |
| 23 | **`@`-mentions** | *not used anywhere* | pstack passes file **paths** in briefs and says "file pointers not inlined context"; no `@file` syntax appears. |
| 24 | **Browser / terminal control** | *delegated, not native* | UI/CLI driving goes through `control-ui` / `control-cli` from the **separate** `cursor-team-kit` plugin (named in `poteto-mode`, `shipping`, `autopilot-full`); pstack itself ships no browser automation. |
| 25 | **Hooks** | *not used anywhere* | No `hooks.json`, no `hooks` manifest key, no hook event names or payloads referenced. Work that other plugins would hook (formatting, gating) is expressed as playbook steps and shell commands instead. |

---

## 10. Versioning and update mechanics

1. **Single version string, duplicated in two manifests** (`0.15.51` in both root and `.cursor-plugin` manifests). There is no changelog file in `pstack/`.
2. **Marketplace re-index** is the update channel: `cursor/plugins` is a git marketplace; Cursor re-indexes a marketplace on push (auto-refresh optional) and hands running Cloud Agents the plugin version they started with ([Cursor plugins docs](https://cursor.com/docs/plugins)).
3. **Claude Code stays pinned** unless auto-update is enabled: the README states third-party marketplaces default to auto-update off, tells the user to enable it in `/plugin` → marketplaces → `cursor-plugins`, and documents the manual `claude plugin update pstack@cursor-plugins`.
4. **Generated harness copy under CI**: `harness/pstack/claude-code/` is generated, and CI fails while it is out of date; the fix is `node scripts/generate-pstack-harness-trees.mjs` plus a commit ([README](https://raw.githubusercontent.com/cursor/plugins/main/pstack/README.md), [generator](https://raw.githubusercontent.com/cursor/plugins/main/scripts/generate-pstack-harness-trees.mjs)).
5. **Docs-drift gate**: `scripts/check-pstack-docs.mjs` fails the build when README/guide counts, links, slash names, or model identifiers drift from the tree.
6. **Config-format versioning inside the user rule**: `# defaults: 3` marks the current role schema; the setup skill migrates `defaults: 2`-era and older rules, `# budget: unlimited`, retired roles, and old model slugs, and re-runs idempotently (overwrite, not append).
7. **Runtime dependency pinning**: `watch-pr` pins `commander@14.0.0` with a `bun.lock` and an install key; `statechart` pins Lean `v4.34.1` and fails loudly on any other pin/version.

---

## 11. Observations and open edges

- **No hooks, commands, rules, or MCP servers ship.** Anyone porting pstack to another harness must supply: slash-skill discovery, subagent spawning with per-agent model/background/readonly/cloud flags, a todo list, an always-applied user rule, on-disk transcripts, and an `/loop`-style wake mechanism. That is exactly the set enumerated in `docs/harness/claude-code.md`.
- **Two external plugin dependencies** are assumed rather than bundled: `cursor-team-kit` for `deslop`, `control-ui`, `control-cli`. `README.md` says so explicitly under "not shipped here".
- **Cursor built-ins assumed**: `/loop`, `/create-skill`, `/add-plugin`, `/automate`, `/autopilot` (deliberately *not* used — `babysit` replaces it).
- **Model names are fictional/forward-dated** (`claude-opus-5-5-xhigh-fast`, `claude-fable-5-2-high`, `gemini-4-neon-xhigh`); the skills treat slugs as opaque host values with a documented grammar and reject-and-fall-back policy, so the design survives slug churn.
- **Largest single artifact** is the `statechart` toolchain (~500 of the 787 tree entries are its test fixtures/corpus), which is unrelated to the orchestration core and can be treated as an optional sub-plugin.
- **`benny` is inert unless installed**: its `SKILL.md` files sit under `automations/`, outside the manifest's `skills: "./skills/"` root, so they never appear in the slash-skill list (stated in `setup-benny/SKILL.md` L9 and `README.md`).

---

## Appendix A — file inventory (non-fixture)

```
pstack/
  plugin.json                        Agent Plugins manifest
  .cursor-plugin/plugin.json         Cursor manifest (skills + agents roots)
  .gitignore                         node_modules/, .DS_Store, *.log
  LICENSE                            MIT
  README.md                          user manual (install, playbooks, skills, principles)
  assets/logo.png                    marketplace logo
  agents/poteto-agent.md             default delegate subagent (is_background, model)
  agents/comment-sicko.md            read-only comment reviewer subagent
  docs/guide/{README,01..10}.md      tutorial series
  docs/guide/images/*.jpg            6 illustrations
  docs/harness/claude-code.md        Cursor -> Claude Code adapter
  automations/benny/                 dormant automation pack (see 3.7)
  skills/poteto-mode/SKILL.md        orchestrator
  skills/poteto-mode/worker.md       subagent contract
  skills/poteto-mode/playbooks/*.md  22 playbooks
  skills/poteto-mode/references/bugbot-triage.md
  skills/poteto-mode/scripts/bootstrap.ts, package.json, bun.lock
  skills/poteto-mode/scripts/watch-pr/{watch-pr,cli,github,policy,render,types}.ts + tests
  skills/poteto-mode/scripts/worktree-audit.sh
  skills/show-me-your-work/{SKILL.md, references/decision-log-template.tsv, scripts/log.sh}
  skills/statechart/{SKILL.md, references/render.md, scripts/**}   TLA+/Lean pipeline
  skills/<other 56 skill dirs>/SKILL.md
```

Skill count check: 60 directories under `pstack/skills/`, of which 24 are `principle-*`; 36 command skills. Playbook count: 22. Agent count: 2.
