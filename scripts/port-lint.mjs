#!/usr/bin/env node
// The port gate. For this package, "pstack ran on Cursor" is history, not a
// description of what ships. `skills/` and `agents/` must not name a Cursor
// mechanism, a Cursor path, or Cursor itself.
//
//   node scripts/port-lint.mjs                 # count, grouped by token
//   node scripts/port-lint.mjs --selftest      # prove the scanner can fail
//   node scripts/port-lint.mjs --write         # rewrite the baseline after a fix
//
// `scripts/port-baseline.json` is the inventory: file -> token -> occurrences.
// `scripts/verify.mjs` requires the measurement to equal it exactly, so an
// occurrence can only leave the tree by someone deleting the baseline entry in
// the same commit. A count that goes up fails harder than a count that goes
// down, but both fail: a stale baseline is a lie about the tree.
//
// The token list is derived from `docs/research/cursor-pstack-plugin.md` §9, the
// upstream dependency table written before this port started. Grep cannot prove
// absence; an enumerated denominator plus one net (proper-noun) can.

import { mkdtemp, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const REPO_ROOT = path.resolve(HERE, "..");
export const BASELINE = path.join(HERE, "port-baseline.json");
export const ROOTS = ["skills", "agents"];
const TEXT = /\.(md|sh|ts|mjs|js|json|txt|ya?ml)$/;

/** One row per upstream dependency. `note` is the disposition, not decoration. */
export const TOKENS = [
  { id: "task-tool", pattern: /subagent_type|\bTask tool\b|\bgeneralPurpose\b|\bgeneral-purpose\b/, note: "pstack_spawn({role})" },
  { id: "subagent-flags", pattern: /\breadonly:\s*(?:true|false)|environment:\s*"cloud"|cloud_base_branch|file_attachments/, note: 'role: "explore", directory' },
  { id: "agent-mode", pattern: /\bagent mode\b/i, note: "the pstack-* subagent roles; pstack_spawn has no agent-mode flag" },
  { id: "readonly-prose", pattern: /\breadonly\b(?!\s*__brand)/, markdownOnly: true, allowTsFence: true, note: 'role: "explore" is read-only; no readonly flag strips MCP access' },
  { id: "background", pattern: /run_in_background/, note: "background: true" },
  { id: "cloud-agent", pattern: /[Cc]ursor cloud agent|\bcloud agents?\b/, note: "worktree + directory" },
  { id: "models-rule", pattern: /pstack-models\.mdc|\.cursor\/rules/, note: "the session role table" },
  { id: "ask-question", pattern: /\bAskQuestion\b|allow_multiple/, note: "the question tool" },
  { id: "todolist", pattern: /todolist|todo list/, note: "a list in the reply; stays a documented skip" },
  { id: "loop", pattern: /\/loop\b/, note: "the automation tool" },
  { id: "automations", pattern: /\bAutomations?\b|update_state|SendToUser|api2\.cursor\.sh|\.cursor\/automations/, note: "the automation tool, or a skip line" },
  { id: "bugbot", pattern: /\bBugbot\b/, note: "an ordinary PR thread, triaged with gh" },
  { id: "grok-bot", pattern: /\bGrok(?:\s+Bot)?\b|(?<!\bno )\bwebhooks?\b/i, note: "no Grok Bot or webhook; the automation tool is the wake path" },
  { id: "transcripts", pattern: /agent-transcripts|\.cursor\/projects/, note: "pstack_transcript" },
  { id: "project-skills", pattern: /\.cursor\/skills/, note: ".opencode/skills" },
  { id: "create-skill", pattern: /\/create-skill\b|\bcreate-skill\b/, note: "hand-write SKILL.md" },
  { id: "custom-mode", pattern: /Custom Modes?\b/, note: "the standing pstack-mode agent" },
  { id: "manifest", pattern: /\.cursor-plugin|\/add-plugin\b|plugin install/, note: "this package's install" },
  { id: "host-docs", pattern: /cursor\.com\//, note: "drop the link, or point at docs.opencode.ai" },
  { id: "dot-cursor", pattern: /\.cursor\//, note: ".opencode/ (any Cursor directory, not just rules and skills)" },
  { id: "slug", pattern: /\b(?:claude|gemini|gpt|fable|cursor)-[a-z0-9][a-z0-9.-]*\b/i, note: "a Cursor model slug; use the role's route" },
  { id: "home", pattern: /~\/\.cursor/, note: "~/.config/opencode" },
  { id: "proper-noun", pattern: /\bCursor(?:'s)?\b/, note: "rewrite the sentence; the net for anything the tokens above miss" },
];

/**
 * Occurrences that stay. Each needs a reason that would survive review, and a
 * token+glob narrow enough that it cannot hide a real breach.
 */
export const ALLOWED = [
  { token: "bugbot", glob: "skills/poteto-mode/scripts/watch-pr/**", reason: "GitHub bot login and review-pass counting; the data it reads, not a host dependency" },
  { token: "grok-bot", glob: "skills/poteto-mode/references/review-bot-triage.md", reason: 'generic GitHub "webhook-endpoint PR" in triage notes, not a host mechanism' },
  { token: "loop", glob: "skills/statechart/scripts/**", reason: "`loop-check.ts` is a filename, not Cursor's /loop" },
  { token: "models-rule", glob: "skills/no-prose/SKILL.md", reason: "enumerates other tools' config files it may be asked to audit" },
  { token: "project-skills", glob: "skills/no-prose/SKILL.md", reason: "enumerates other tools' config files it may be asked to audit" },
  { token: "dot-cursor", glob: "skills/no-prose/SKILL.md", reason: "enumerates other tools' config files it may be asked to audit" },
  { token: "slug", glob: "skills/poteto-mode/scripts/package.json", reason: "npm name of a vendored tool; renaming invalidates its lockfile and the bootstrap install key" },
  { token: "slug", glob: "skills/statechart/scripts/package.json", reason: "npm name of a vendored tool; renaming invalidates its lockfile and the bootstrap install key" },
];

function allowed(file, token) {
  return ALLOWED.some((entry) => entry.token === token && matches(file, entry.glob));
}

/** Segment-wise glob match for `**` and `*`. Avoids regex escaping bugs. */
export function matches(file, glob) {
  const f = file.split("/");
  const g = glob.split("/");
  const walk = (i, j) => {
    if (j === g.length) return i === f.length;
    if (g[j] === "**") return walk(i, j + 1) || (i < f.length && walk(i + 1, j));
    if (i === f.length) return false;
    return (g[j] === "*" || g[j] === f[i]) && walk(i + 1, j + 1);
  };
  return walk(0, 0);
}

export const keyOf = (file, token) => `${file}\u0000${token}`;
export const splitKey = (key) => {
  const at = key.indexOf("\u0000");
  return [key.slice(0, at), key.slice(at + 1)];
};

async function walk(dir, base = dir, out = []) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      await walk(full, base, out);
    } else if (TEXT.test(entry.name)) {
      out.push(path.relative(base, full).split(path.sep).join("/"));
    }
  }
  return out;
}

/** Lines inside Markdown fenced TypeScript blocks, where `readonly` is ordinary TS syntax. */
function markdownFencedTsLines(lines) {
  const mask = new Array(lines.length).fill(false);
  let fence = null;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (!fence) {
      const open = /^\s*(`{3,}|~{3,})\s*([^\s`]*)/.exec(line);
      if (open) {
        fence = {
          char: open[1][0],
          length: open[1].length,
          ts: /^(?:ts|tsx|typescript)$/i.test(open[2]),
        };
      }
      continue;
    }
    const trimmed = line.trim();
    if (trimmed.length >= fence.length && [...trimmed].every((char) => char === fence.char)) {
      fence = null;
      continue;
    }
    if (fence.ts) mask[i] = true;
  }
  return mask;
}

/** `Map<"file\0token", count>` over the given roots. A line counts once per token. */
export async function scan(roots = ROOTS, base = REPO_ROOT) {
  const hits = new Map();
  for (const root of roots) {
    const files = await walk(path.join(base, root), path.join(base, root));
    for (const rel of files) {
      const file = root === "." ? rel : `${root}/${rel}`;
      const text = await readFile(path.join(base, root, rel), "utf8");
      const lines = text.split(/\r?\n/);
      const fencedTs = file.endsWith(".md") ? markdownFencedTsLines(lines) : [];
      for (const token of TOKENS) {
        if (token.markdownOnly && !file.endsWith(".md")) continue;
        if (allowed(file, token.id)) continue;
        let count = 0;
        for (let i = 0; i < lines.length; i += 1) {
          if (token.allowTsFence && fencedTs[i]) continue;
          if (token.pattern.test(lines[i])) count += 1;
        }
        if (count) hits.set(keyOf(file, token.id), count);
      }
    }
  }
  return hits;
}

/** `{ "skills/x/SKILL.md": { "home": 2 } }`, sorted so the file diffs cleanly. */
export function toBaseline(hits) {
  const out = {};
  for (const key of [...hits.keys()].sort()) {
    const [file, token] = splitKey(key);
    out[file] ??= {};
    out[file][token] = hits.get(key);
  }
  return out;
}

export function fromBaseline(data) {
  const hits = new Map();
  for (const [file, tokens] of Object.entries(data ?? {})) {
    for (const [token, count] of Object.entries(tokens ?? {})) {
      hits.set(keyOf(file, token), Number(count));
    }
  }
  return hits;
}

export async function readBaseline(file = BASELINE) {
  try {
    return fromBaseline(JSON.parse(await readFile(file, "utf8")));
  } catch {
    return new Map();
  }
}

/** The gate must be able to fail, or a green run proves nothing. */
export async function selftest() {
  const dir = await mkdtemp(path.join(os.tmpdir(), "port-lint-"));
  try {
    await writeFile(
      path.join(dir, "bad.md"),
      [
        "Write the rule to `~/.cursor/rules/pstack-models.mdc`.",
        "Spawn a general-purpose investigator in agent mode because readonly strips MCP access, then wake a Grok Bot over a webhook.",
      ].join("\n") + "\n",
    );
    await writeFile(
      path.join(dir, "mild.md"),
      [
        'Spawn a pstack worker with `pstack_spawn({role: "code"})`.',
        'Brand a type with `{ readonly __brand: "AgentId" }`.',
        "```ts",
        "interface X { readonly owner: string; }",
        "```",
        "The automation has no webhook URL.",
      ].join("\n") + "\n",
    );
    await writeFile(path.join(dir, "mild.ts"), "interface X { readonly owner: string; }\n");
    const hits = await scan(["."], dir);
    const seen = [...hits.keys()];
    const bad = seen.filter((key) => ["mild.md", "mild.ts"].includes(splitKey(key)[0]));
    const caught = new Set(seen.filter((key) => splitKey(key)[0] === "bad.md").map((key) => splitKey(key)[1]));
    const expected = ["agent-mode", "readonly-prose", "grok-bot", "models-rule", "task-tool"];
    const missing = expected.filter((id) => !caught.has(id));
    if (bad.length || missing.length) {
      throw new Error(`selftest: missing ${missing.join(", ") || "none"} in the dirty sample, flagged the clean one ${bad.length} time(s)`);
    }
    return caught.size;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

function groupByToken(hits) {
  const rows = new Map();
  for (const [key, count] of hits) {
    const [file, token] = splitKey(key);
    const row = rows.get(token) ?? { occurrences: 0, files: new Set() };
    row.occurrences += count;
    row.files.add(file);
    rows.set(token, row);
  }
  return rows;
}

async function main() {
  const argv = process.argv.slice(2);
  if (argv.includes("--selftest")) {
    const caught = await selftest();
    console.log(`selftest: ok, caught ${caught} token(s) in the dirty sample, 0 in the clean one`);
    return;
  }

  const hits = await scan();
  if (argv.includes("--write")) {
    await writeFile(BASELINE, `${JSON.stringify(toBaseline(hits), null, 2)}\n`);
    console.log(`baseline: wrote ${hits.size} entr(ies) to ${path.relative(REPO_ROOT, BASELINE)}`);
    return;
  }

  const rows = groupByToken(hits);
  for (const token of TOKENS) {
    const row = rows.get(token.id);
    if (!row) continue;
    console.log(`${token.id.padEnd(15)} ${String(row.files.size).padStart(2)} files ${String(row.occurrences).padStart(3)} hits  -> ${token.note}`);
  }
  console.log(`---\n${hits.size} entr(ies), ${[...hits.values()].reduce((a, b) => a + b, 0)} occurrence(s)`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main().catch((error) => {
    console.error(error.message ?? error);
    process.exit(1);
  });
}
