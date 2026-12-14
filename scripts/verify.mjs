#!/usr/bin/env node
// Check the contract every install depends on. Fails on anything that would make a
// skill or agent parse on one machine and vanish on another.
//
//   node scripts/verify.mjs [--root <installed skills root>]

import { readdir, readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readBaseline, scan, selftest, splitKey } from "./port-lint.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const KEBAB = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const CURSOR_KEYS = ["icon", "color", "paths"];

function arg(name) {
  const i = process.argv.indexOf(name);
  return i === -1 ? undefined : process.argv[i + 1];
}

function frontmatter(text) {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) return { keys: new Set(), data: {} };
  const end = normalized.indexOf("\n---", 4);
  if (end === -1) return { keys: new Set(), data: {} };
  const lines = normalized.slice(4, end).split("\n");
  const keys = new Set();
  const data = {};
  for (const line of lines) {
    const match = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/.exec(line);
    if (!match) continue;
    keys.add(match[1]);
    data[match[1]] = match[2].trim().replace(/^["']|["']$/g, "");
  }
  return { keys, data };
}

const errors = [];
const warnings = [];

async function checkSkills(root) {
  const entries = await readdir(root, { withFileTypes: true });
  const dirs = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);

  for (const id of dirs) {
    const file = path.join(root, id, "SKILL.md");
    if (!existsSync(file)) {
      errors.push(`${id}: missing SKILL.md`);
      continue;
    }

    const { keys, data } = frontmatter(await readFile(file, "utf8"));
    if (!data.name) errors.push(`${id}: missing name`);
    if (data.name && data.name !== id) errors.push(`${id}: name "${data.name}" does not match directory`);
    if (!KEBAB.test(id)) errors.push(`${id}: id is not kebab-case`);
    if (!data.description) errors.push(`${id}: missing description`);
    for (const key of CURSOR_KEYS) {
      if (keys.has(key)) errors.push(`${id}: Cursor-only frontmatter key "${key}" survived`);
    }
  }

  return dirs;
}

async function checkRouting(root) {
  const mode = path.join(root, "poteto-mode", "SKILL.md");
  const playbooks = path.join(root, "poteto-mode", "playbooks");
  if (!existsSync(mode) || !existsSync(playbooks)) {
    errors.push("poteto-mode: SKILL.md or playbooks/ missing");
    return;
  }

  const body = await readFile(mode, "utf8");
  const section = body.split("## Playbooks")[1] ?? "";
  const slug = (value) =>
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "");
  const flat = `-${slug(section)}-`;
  const onDisk = new Set(
    (await readdir(playbooks))
      .filter((file) => file.endsWith(".md"))
      .map((file) => file.replace(/\.md$/, "")),
  );

  for (const id of onDisk) {
    if (!flat.includes(`-${id}-`)) {
      errors.push(`routing: ${id}.md on disk but not named in poteto-mode's Playbooks section`);
    }
  }

  console.log(`routing: ${onDisk.size} playbooks on disk, all named in poteto-mode`);
}

/** The binding is the one file poteto-mode routes to; a missing target is a broken run. */
async function checkHarness(root) {
  const file = path.join(root, "pstack-harness", "SKILL.md");
  if (!existsSync(file)) {
    errors.push("pstack-harness: SKILL.md missing");
    return;
  }

  const body = await readFile(file, "utf8");
  if (!body.includes("pstack_spawn")) errors.push("pstack-harness: does not name pstack_spawn");
  for (const role of ["code", "judge", "worker", "explore", "reviewer", "comment"]) {
    if (!body.includes(`pstack-${role}`)) {
      errors.push(`pstack-harness: does not name pstack-${role}`);
    }
  }

  let commit = "";
  try {
    const manifest = JSON.parse(await readFile(path.join(ROOT, "pstack.json"), "utf8"));
    commit = String(manifest.upstream?.commit ?? "");
  } catch {}

  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skill = path.join(root, entry.name, "SKILL.md");
    if (!existsSync(skill)) continue;
    const text = await readFile(skill, "utf8");
    for (const match of text.matchAll(/\]\(\.\.\/pstack-harness\/([^)#]+)(?:#[^)]*)?\)/g)) {
      const target = path.resolve(root, entry.name, "..", "pstack-harness", match[1]);
      if (!existsSync(target)) {
        errors.push(`${entry.name}: link to ../pstack-harness/${match[1]} does not resolve`);
      }
    }
    for (const match of text.matchAll(
      /https:\/\/github\.com\/cursor\/plugins\/blob\/([0-9a-f]{7,40})\//g,
    )) {
      if (commit && !commit.startsWith(match[1])) {
        errors.push(`${entry.name}: doc link pins ${match[1]}, pstack.json pins ${commit}`);
      }
    }
  }
}

/**
 * Every literal `subagent_type: "x"` in a skill must have a row in the binding.
 * This is the check that would have caught the missing comment-sicko agent.
 */
async function checkSubagentReferences(root) {
  const harness = await readFile(path.join(root, "pstack-harness", "SKILL.md"), "utf8");
  const seen = new Set();

  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(full);
        continue;
      }
      if (!entry.name.endsWith(".md")) continue;
      const text = await readFile(full, "utf8");
      for (const match of text.matchAll(/subagent_type:\s*"([^"]+)"/g)) {
        seen.add(match[1]);
        if (!harness.includes(`subagent_type: "${match[1]}"`)) {
          errors.push(
            `${path.relative(root, full)}: subagent_type "${match[1]}" has no pstack-harness mapping`,
          );
        }
      }
    }
  }

  await walk(root);
  if (seen.size) {
    console.log(`subagents: ${[...seen].sort().join(", ")} mapped in pstack-harness`);
  }
}

async function checkAgents() {
  const file = path.join(ROOT, "src", "index.ts");
  const source = await readFile(file, "utf8");
  const ids = new Set([...source.matchAll(/id:\s*"(pstack-[a-z]+)"/g)].map((match) => match[1]));
  const expected = [
    "pstack-code",
    "pstack-comment",
    "pstack-explore",
    "pstack-judge",
    "pstack-mode",
    "pstack-reviewer",
    "pstack-worker",
  ];
  for (const id of expected) if (!ids.has(id)) errors.push(`agents: ${id} not registered in src/index.ts`);
  for (const id of ids) if (!expected.includes(id)) warnings.push(`agents: unexpected role ${id}`);
}

/** The role table has three copies of the same truth: the plugin, the CLI, and the setup skill. */
async function checkModels() {
  const roles = [
    "feature, refactoring",
    "bug-fix",
    "perf-issue",
    "hillclimb",
    "judgment and prose",
    "arena runners",
    "arena cross-judge pool",
    "swarm workers",
    "interrogate reviewers",
  ];
  const plugin = await readFile(path.join(ROOT, "src", "models.ts"), "utf8");
  const setup = await readFile(path.join(ROOT, "overrides", "skills", "setup-pstack", "SKILL.md"), "utf8");
  const cli = await readFile(path.join(ROOT, "bin", "init.mjs"), "utf8");

  for (const role of roles) {
    if (!plugin.includes(`"${role}"`)) errors.push(`models: role "${role}" missing from src/models.ts`);
    if (!setup.includes(`"${role}"`)) errors.push(`models: role "${role}" missing from the setup-pstack override`);
    if (!cli.includes(`"${role}"`)) errors.push(`models: role "${role}" missing from bin/init.mjs`);
  }
  if (!setup.includes("pstack.models.json")) errors.push("models: setup-pstack does not name pstack.models.json");
}

/**
 * The port must only shrink. `port-baseline.json` names every remaining Cursor
 * dependency, so nothing can be missed by accident: an occurrence leaves the
 * tree only when someone deletes its baseline entry in the same commit, and a
 * new one fails immediately. Both directions are errors; a stale baseline is a
 * lie about the tree, and the selftest proves the scanner can still fail.
 */
async function checkPort() {
  const caught = await selftest();
  const current = await scan();
  const baseline = await readBaseline();

  const files = new Set();
  let total = 0;
  for (const [key, count] of current) {
    files.add(splitKey(key)[0]);
    total += count;
  }

  for (const [key, count] of current) {
    const [file, token] = splitKey(key);
    const expected = baseline.get(key) ?? 0;
    if (count > expected) {
      errors.push(
        `port: ${file}: "${token}" appears ${count}x, baseline ${expected} — new Cursor wording; rewrite it instead of raising the baseline`,
      );
    }
  }
  for (const [key, count] of baseline) {
    const [file, token] = splitKey(key);
    const found = current.get(key) ?? 0;
    if (found < count) {
      errors.push(
        `port: ${file}: baseline says "${token}" ${count}x but found ${found} — lower scripts/port-baseline.json in the same commit`,
      );
    }
  }

  console.log(`port: ${total} occurrence(s) in ${files.size} file(s), baseline ${baseline.size} entr(ies); selftest caught ${caught}`);
}

async function main() {
  const root = path.resolve(arg("--root") ?? path.join(ROOT, "skills"));
  if (!existsSync(root)) {
    console.error(`missing skills root: ${root}`);
    process.exit(1);
  }

  const dirs = await checkSkills(root);
  await checkRouting(root);
  await checkHarness(root);
  await checkSubagentReferences(root);
  await checkAgents();
  await checkModels();
  await checkPort();

  console.log(`checked ${dirs.length} skill(s) in ${root}`);
  for (const warning of warnings) console.log(`warning: ${warning}`);
  for (const error of errors) console.error(`error: ${error}`);
  if (errors.length) process.exit(1);
  console.log("ok");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
