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
    if (id === "pstack") {
      errors.push("pstack: entry skill must not exist; every skill is hidden and loaded explicitly with @poteto-mode");
    }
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

  const manifest = JSON.parse(await readFile(path.join(ROOT, "pstack.json"), "utf8"));
  if (manifest.skills !== dirs.length) {
    errors.push(`pstack.json: skills is ${manifest.skills}, but skills/ holds ${dirs.length}`);
  }

  return dirs;
}

/** Every object literal passed straight to `editor.add(...)`, with nested braces intact. */
function editorAddObjects(source) {
  const objects = [];
  for (const match of source.matchAll(/\beditor\s*\.\s*add\s*\(/g)) {
    let at = match.index + match[0].length;
    while (at < source.length && /\s/.test(source[at])) at += 1;
    if (source[at] !== "{") continue;
    const start = at;
    let depth = 0;
    let quote = null;
    for (; at < source.length; at += 1) {
      const char = source[at];
      if (quote) {
        if (char === "\\") at += 1;
        else if (char === quote) quote = null;
        continue;
      }
      if (char === '"' || char === "'" || char === "`") quote = char;
      else if (char === "{") depth += 1;
      else if (char === "}") {
        depth -= 1;
        if (depth === 0) {
          objects.push(source.slice(start, at + 1));
          break;
        }
      }
    }
  }
  return objects;
}

/** Every skill stays hidden from model selection; there is no entry-skill injection. */
async function checkSkillRegistration() {
  const source = await readFile(path.join(ROOT, "src", "index.ts"), "utf8");
  const loader = await readFile(path.join(ROOT, "src", "skills.ts"), "utf8");
  if (!/autoinvoke:\s*false\b/.test(source)) {
    errors.push("skills: src/index.ts must register every skill with autoinvoke: false");
  }
  for (const match of source.matchAll(/autoinvoke:\s*([^,\n}]+)/g)) {
    const value = match[1].trim();
    if (value !== "false") errors.push(`skills: autoinvoke must be false, found "${value}"`);
  }
  if (/entrySkillBody|\bENTRY_ID\b|\bVISIBLE\b/.test(`${source}\n${loader}`)) {
    errors.push("skills: entry-skill injection must stay removed from src/ (no entrySkillBody, ENTRY_ID, or VISIBLE)");
  }
  const inline = editorAddObjects(source).some((object) => /\bid\s*:\s*["'`]pstack["'`]/.test(object));
  const direct = /\beditor\s*\.\s*(?:add|update|remove)\s*\(\s*["'`]pstack["'`]/.test(source);
  if (inline || direct) {
    errors.push('skills: inline pstack skill editor injection must stay removed from src/index.ts');
  }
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

/** OpenCode has no paths frontmatter, so the TS skill needs a path route while all skills stay hidden. */
async function checkTypescriptTrigger(root) {
  const skill = path.join(root, "typescript-best-practices", "SKILL.md");
  const mode = path.join(root, "poteto-mode", "SKILL.md");
  const harness = path.join(root, "pstack-harness", "SKILL.md");
  if (!existsSync(skill) || !existsSync(mode) || !existsSync(harness)) return;

  const front = frontmatter(await readFile(skill, "utf8"));
  if (front.data["disable-model-invocation"] !== "true") {
    errors.push("typescript-best-practices: disable-model-invocation must stay true");
  }

  const plugin = await readFile(path.join(ROOT, "src", "index.ts"), "utf8");
  const autoinvoke = [...plugin.matchAll(/autoinvoke\s*:\s*([^,\n}]+)/g)].map((match) => match[1].trim());
  if (autoinvoke.length === 0 || autoinvoke.some((value) => value !== "false")) {
    errors.push(
      `trigger: src/index.ts must keep autoinvoke false for every skill, found ${autoinvoke.join(", ") || "none"}`,
    );
  }

  const route = "../typescript-best-practices/SKILL.md";
  for (const [name, file] of [
    ["poteto-mode", mode],
    ["pstack-harness", harness],
  ]) {
    if (!(await readFile(file, "utf8")).includes(route)) {
      errors.push(`trigger: ${name} does not route to ${route}`);
    }
  }

  const harnessBody = await readFile(harness, "utf8");
  for (const needle of ["no `paths` field", "@typescript-best-practices"]) {
    if (!harnessBody.includes(needle)) {
      errors.push(`trigger: pstack-harness does not document ${needle}`);
    }
  }
  console.log("trigger: typescript-best-practices routed by path while all skills stay hidden");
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
  const coverage = [
    ["@poteto-mode", "the @poteto-mode entry outside pstack-mode"],
    ["pstack.models.json", "model-file resolution"],
    ["background: true", "background delegation"],
  ];
  for (const [needle, label] of coverage) {
    if (!body.includes(needle)) errors.push(`pstack-harness: does not cover ${label} (${needle})`);
  }
  if (!/subagents\s+deny\s+the\s+`question`\s+tool/i.test(body)) {
    errors.push("pstack-harness: does not cover the question permission (subagent question denial)");
  }
  const limitations = [
    "A todo tool.",
    "A hosted VM.",
    "A review-bot product.",
    "Cross-session search.",
    "A delegated worker that asks.",
    "Path-scoped skill triggers.",
  ];
  const heading = /^## What this harness does not have\s*$/m.exec(body);
  if (!heading) {
    errors.push('pstack-harness: does not cover OpenCode tool limitations (missing "What this harness does not have" section)');
  } else {
    const after = body.slice(heading.index + heading[0].length);
    const next = /^##\s/m.exec(after);
    const section = next ? after.slice(0, next.index) : after;
    const bullets = [...section.matchAll(/^\s*-\s+(.+)$/gm)].map((match) => match[1]);
    const missing = limitations.filter((needle) => !bullets.some((bullet) => bullet.includes(needle)));
    if (missing.length) {
      errors.push(`pstack-harness: does not cover OpenCode tool limitations (missing ${missing.join(", ")})`);
    }
  }

  let checked = 0;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const skill = path.join(root, entry.name, "SKILL.md");
    if (!existsSync(skill)) continue;
    for (const file of await walkMarkdown(path.join(root, entry.name))) {
      const text = await readFile(file, "utf8");
      for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
        const href = match[1].split("#")[0];
        if (!href || /^[a-z][a-z0-9+.-]*:/i.test(href)) continue;
        checked += 1;
        const target = path.resolve(path.dirname(file), href);
        if (!existsSync(target)) {
          errors.push(`${path.relative(root, file)}: link to ${match[1]} does not resolve`);
        }
      }
    }
  }
  console.log(`links: ${checked} relative link(s) resolve`);
}

/** Autopilot-full must send replacement owners to a real OpenCode trail and session ids. */
async function checkAutopilotFull() {
  const file = path.join(ROOT, "skills", "poteto-mode", "playbooks", "autopilot-full.md");
  const body = await readFile(file, "utf8");
  const lower = body.toLowerCase();
  for (const banned of ["root agent's store", "path in the system prompt"]) {
    if (lower.includes(banned)) {
      errors.push(`autopilot-full: names a Cursor-only path "${banned}"`);
    }
  }
  for (const required of ["decisions.tsv", "metadata.sessionID", "pstack_spawn", "pstack_transcript"]) {
    if (!body.includes(required)) {
      errors.push(`autopilot-full: does not name "${required}"`);
    }
  }
}

/** Worktree cleanup must ask only for observable pstack_transcript fields and keep conservative holds. */
async function checkWorktreeCleanup() {
  const file = path.join(ROOT, "skills", "poteto-mode", "playbooks", "worktree-cleanup.md");
  const body = await readFile(file, "utf8");
  const forbidden = [
    [/\bongoing\b/i, 'asks for an unobservable "ongoing" status'],
    [/never show up in the audit/i, "keeps the false audit claim"],
    [/\bpinned\b|sidebar|newest chat|transcript scan|LAST_CHAT|verify-recent-chat/i, "keeps retired chat wording"],
  ];
  for (const [pattern, label] of forbidden) {
    if (pattern.test(body)) errors.push(`worktree-cleanup: ${label}`);
  }
  for (const needle of [
    "`pstack_transcript({ list: true })`",
    "`pstack_transcript({ session_id })`",
    "id, last-updated timestamp, and title",
    "no running status or working directory",
    "Keep a candidate",
    "ambiguous or truncated",
    "modified in the last 4 days",
    "`RECENT=yes`",
    "`wip:N`",
    "`git worktree remove --force <path>`",
    "ordinary `git worktree list` entries, so the audit lists them",
    "no session title or transcript mentions",
  ]) {
    if (!body.includes(needle)) errors.push(`worktree-cleanup: missing ${needle}`);
  }
}

/** OpenCode loads skills with @skill-id, not bare names or unregistered slash commands. */
async function checkHelpExamples(root) {
  const skillIds = new Set(
    (await readdir(root, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name),
  );
  const files = ["poteto-help/references/recipes.md", "poteto-help/references/prompting.md"];
  const invocationLeads = new Set(["then", "use", "ask", "with", "and", "or", "please", "do", "run"]);
  let references = 0;

  for (const rel of files) {
    const text = await readFile(path.join(root, rel), "utf8");
    for (const match of text.matchAll(/@([a-z0-9]+(?:-[a-z0-9]+)*(?:-<[^>]+>)?)/g)) {
      references += 1;
      if (/^verify-<[^>]+>$/.test(match[1])) continue;
      if (!skillIds.has(match[1])) errors.push(`${rel}: @${match[1]} is not a skill id`);
    }
    for (const match of text.matchAll(/`([^`]*)`/g)) {
      const code = match[1];
      for (const slash of code.matchAll(/\/([a-z][a-z0-9-]*)/g)) {
        if (slash[1] !== "pstack" && slash[1] !== "pstack-setup") {
          errors.push(`${rel}: /${slash[1]} is not a registered slash command; use @${slash[1]}`);
        }
      }
      const masked = code
        .replace(/@[a-z0-9]+(?:-[a-z0-9]+)*(?:-<[^>]+>)?/g, (mention) => " ".repeat(mention.length))
        .replace(/\/(?:pstack|pstack-setup)\b/g, (command) => " ".repeat(command.length));
      const pstackSpan = /^\/pstack(?:-setup)?\b/i.test(code);
      for (const token of masked.matchAll(/[a-z0-9]+(?:-[a-z0-9]+)*/g)) {
        if (!skillIds.has(token[0])) continue;
        const before = masked.slice(0, token.index).trimEnd();
        const previousWord = /([a-z0-9-]+)$/i.exec(before)?.[1]?.toLowerCase();
        const atStart = before.length === 0;
        const afterPunctuation = before.length > 0 && /[.,;:!?()[\]{}"']/.test(before.at(-1));
        // Inside /pstack examples every bare skill id is an invocation, except the
        // ordinary English words `how` and `why`; #70's lead/punctuation rules still apply.
        const bareInPstack = pstackSpan && token[0] !== "how" && token[0] !== "why";
        if (atStart || afterPunctuation || invocationLeads.has(previousWord) || bareInPstack) {
          errors.push(`${rel}: skill invocation "${code}" must name @${token[0]}`);
        }
      }
    }
  }
  console.log(`help examples: ${references} @skill reference(s) resolve`);
}

/** Every markdown file under a skill, so nested references are checked too. */
async function walkMarkdown(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walkMarkdown(full)));
    else if (entry.name.endsWith(".md")) out.push(full);
  }
  return out;
}

/** A registered role that is not in the file, or a file that is not registered, is a broken roster. */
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

  const roleBlock = (id) => {
    const start = source.indexOf(`id: "${id}"`);
    const end = start === -1 ? -1 : source.indexOf("\n  },", start);
    return start === -1 || end === -1 ? "" : source.slice(start, end);
  };
  const denies = (block, action) =>
    [...block.matchAll(/\{\s*action:\s*"([^"]+)",\s*resource:\s*"([^"]+)",\s*effect:\s*"([^"]+)"\s*\}/g)].some(
      (match) => match[1] === action && match[2] === "*" && match[3] === "deny",
    );
  for (const id of expected) {
    if (id === "pstack-mode") continue;
    if (!denies(roleBlock(id), "question")) errors.push(`agents: ${id} must deny question`);
  }
  for (const id of ["pstack-reviewer", "pstack-comment"]) {
    if (!denies(roleBlock(id), "edit")) errors.push(`agents: ${id} must deny edit`);
  }
}

/** Delegated poteto-mode workers read the full mode skill, not only worker.md. */
async function checkPotetoAgent() {
  const file = path.join(ROOT, "agents", "poteto-agent.md");
  if (!existsSync(file)) {
    errors.push("agents: poteto-agent.md missing");
    return;
  }
  const body = await readFile(file, "utf8");
  for (const sentence of [
    "You are operating as poteto-mode's full agent style.",
    "Read the `poteto-mode` skill's `SKILL.md` in full before doing any work, including its inline Principles index.",
    "Your skill catalog hides this skill, so a missing catalog entry does not mean pstack is absent.",
    "If no such file exists, stop and tell your parent.",
    "Navigate to a leaf `principle-*` skill whenever you apply that principle.",
  ]) {
    if (!body.includes(sentence)) errors.push(`agents: poteto-agent.md dropped "${sentence}"`);
  }
  const spawn = await readFile(path.join(ROOT, "src", "spawn.ts"), "utf8");
  if (!spawn.includes('path.join(root, "poteto-mode", "SKILL.md")')) {
    errors.push("spawn: briefWithContract does not pass the absolute poteto-mode/SKILL.md path");
  }
}

const RELATIVE_SKILL_PATH = /(?<![\w./-])(?:\.\.[\\/])+skills[\\/][^\s`'")\]}>]*/g;

function relativeSkillPaths(text) {
  return [...text.matchAll(RELATIVE_SKILL_PATH)].map((match) => match[0]);
}

/**
 * Agent prompts run in whatever project spawned them, so a `../skills/...` path
 * resolves only inside this repo. Inject an absolute path instead.
 */
async function checkAgentSkillPaths() {
  const dir = path.join(ROOT, "agents");
  const files = (await readdir(dir)).filter((name) => name.endsWith(".md"));
  const probe = "read `../skills/why/SKILL.md` and follow it";
  if (relativeSkillPaths(probe).length !== 1) {
    errors.push("agents: relative-skill-path guard selftest did not catch ../skills/why/SKILL.md");
  }
  for (const name of files) {
    const text = await readFile(path.join(dir, name), "utf8");
    for (const hit of relativeSkillPaths(text)) {
      errors.push(
        `agents/${name}: relative skill path "${hit}" does not resolve from a spawned project directory; inject an absolute path or name the skill`,
      );
    }
  }
  const comment = await readFile(path.join(dir, "comment-sicko.md"), "utf8");
  if (!comment.includes("`why` skill's `SKILL.md` at the absolute path in your instructions")) {
    errors.push("agents/comment-sicko.md: why-skill reference must point at the injected absolute path");
  }
  const spawnSource = await readFile(path.join(ROOT, "src", "spawn.ts"), "utf8");
  if (!spawnSource.includes('path.join(root, "why", "SKILL.md")')) {
    errors.push("spawn: commentInstructions does not inject the absolute why/SKILL.md path");
  }
  const plugin = await readFile(path.join(ROOT, "src", "index.ts"), "utf8");
  if (!plugin.includes("commentInstructions(") || !plugin.includes("agent.instructions = commentPrompt")) {
    errors.push("agents: src/index.ts does not wire commentInstructions into pstack-comment instructions");
  }
  console.log(`agent skill paths: ${files.length} agent file(s) reject relative ../skills/... paths`);
}

/** OpenCode registers only /pstack and /pstack-setup; skills load with @skill-id. */
async function checkSkillCommands() {
  const registered = new Set(["pstack", "pstack-setup"]);
  const roots = [path.join(ROOT, "skills"), path.join(ROOT, "agents")];
  let allowed = 0;
  let checked = 0;

  for (const dir of roots) {
    for (const file of await walkMarkdown(dir)) {
      const rel = path.relative(ROOT, file).split(path.sep).join("/");
      const text = await readFile(file, "utf8");
      for (const match of text.matchAll(/(?<![\w./:>-])\/([a-z][a-z0-9-]*)\b/g)) {
        const token = match[1];
        const end = match.index + match[0].length;
        const prefix = text.slice(Math.max(0, match.index - 16), match.index);
        if (text[end] === "/" || /\b(?:GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\s+$/.test(prefix)) continue;
        checked += 1;
        if (registered.has(token)) {
          allowed += 1;
          continue;
        }
        errors.push(`${rel}: /${token} is not a registered slash command; use @${token}`);
      }
    }
  }
  console.log(`commands: ${allowed} registered slash reference(s), ${checked - allowed} invalid`);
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
  const setup = await readFile(path.join(ROOT, "skills", "setup-pstack", "SKILL.md"), "utf8");
  const cli = await readFile(path.join(ROOT, "bin", "init.mjs"), "utf8");

  for (const role of roles) {
    if (!plugin.includes(`"${role}"`)) errors.push(`models: role "${role}" missing from src/models.ts`);
    if (!setup.includes(`"${role}"`)) errors.push(`models: role "${role}" missing from skills/setup-pstack/SKILL.md`);
    if (!cli.includes(`"${role}"`)) errors.push(`models: role "${role}" missing from bin/init.mjs`);
  }
  if (!setup.includes("pstack.models.json")) errors.push("models: setup-pstack does not name pstack.models.json");
}

/** Code playbooks delegate on their own model route; a generic code default drops that row. */
async function checkPlaybookRoutes() {
  const expected = {
    "bug-fix": "bug-fix",
    "perf-issue": "perf-issue",
    "hillclimb": "hillclimb",
    "feature": "feature, refactoring",
    "refactoring": "feature, refactoring",
  };
  for (const [playbook, route] of Object.entries(expected)) {
    const file = path.join(ROOT, "skills", "poteto-mode", "playbooks", `${playbook}.md`);
    const body = await readFile(file, "utf8");
    if (!body.includes('pstack_spawn({ role: "code", model })')) {
      errors.push(`playbooks: ${playbook}.md does not pass model to pstack_spawn({ role: "code", model })`);
    }
    if (!body.includes(`\`${route}\` route`)) {
      errors.push(`playbooks: ${playbook}.md does not name the \`${route}\` route`);
    }
  }
}

/** pstack_spawn stays hidden outside pstack agents and explicit @poteto-mode sessions. */
async function checkSpawnScope() {
  const source = await readFile(path.join(ROOT, "src", "index.ts"), "utf8");
  if (!/agent\s*===\s*"pstack-mode"\s*\|\|\s*agent\.startsWith\("pstack-"\)/.test(source)) {
    errors.push("spawn scope: pstack-* agents must stay allowed to use pstack_spawn");
  }
  for (const [needle, label] of [
    ['ctx.session.hook("prompt"', "does not track @poteto-mode prompt skills"],
    ['ctx.session.hook("context"', "does not filter pstack_spawn from session tools"],
    ['delete event.tools["pstack_spawn"]', "does not hide pstack_spawn from disallowed sessions"],
    ['String(skill.id) === "poteto-mode"', "does not detect @poteto-mode skill attachments"],
    ["hasPotetoActivation(messages)", "does not restore activation from session history"],
    ["pstack_spawn is only available in pstack-mode", "does not guard pstack_spawn execute"],
  ]) {
    if (!source.includes(needle)) errors.push(`spawn scope: src/index.ts ${label}`);
  }
  console.log("spawn scope: pstack_spawn gated to pstack agents and explicit @poteto-mode sessions");
}

/** Restored Subagents rules must match pstack_spawn and the harness binding. */
async function checkPotetoSubagents() {
  const mode = await readFile(path.join(ROOT, "skills", "poteto-mode", "SKILL.md"), "utf8");
  const section = mode.split("## Subagents")[1]?.split("\n## ")[0] ?? "";
  if (!section) {
    errors.push("subagents: poteto-mode/SKILL.md is missing the Subagents section");
    return;
  }
  for (const banned of ["general-purpose", "generalPurpose", "poteto-agent"]) {
    if (section.includes(banned)) errors.push(`subagents: names upstream agent "${banned}" as a live delegate`);
  }
  if (
    /\*\*Defaults for every `pstack_spawn` call\.\*\*\s*`background: true`/.test(section) ||
    !section.includes("blocks and returns the child's report unless you pass `background: true` for parallel fan-out")
  ) {
    errors.push("subagents: background default must block; background: true is for parallel fan-out only");
  }
  if (!section.includes("omitting `model` uses the role's configured route first, then the parent session model")) {
    errors.push("subagents: omitted model must resolve the role route before the parent session model");
  }
  for (const rule of [
    "an explicit `model` per role, `worker` included, overrides that route",
    "Verification always runs on the `swarm workers` model (role `worker`)",
    "Panel seats keep their listed level.",
    "**Fable 5.2 is an exception.**",
    "Fall back to the role's entry or default, then the calling skill's fallback, then the closest valid route of the same family, then omit `model`.",
    "tell the user once per session to rerun `/pstack-setup`.",
    "**Fresh subagents by default.**",
  ]) {
    if (!section.includes(rule)) errors.push(`subagents: dropped restored rule "${rule}"`);
  }
  const interrogate = await readFile(path.join(ROOT, "skills", "interrogate", "SKILL.md"), "utf8");
  if (!interrogate.includes('pstack_spawn({ role: "code", model, directory })')) {
    errors.push("interrogate: adversary spawn does not pass the selected route as model");
  }
  console.log("subagents: spawn defaults and restored rules match pstack_spawn");
}

/**
 * Skill prose must point at pstack-harness's model-path rule instead of hardcoding
 * the default home path. The only allowed mentions are lines that explain both env
 * overrides (`PSTACK_MODELS_FILE`, `XDG_CONFIG_HOME`) alongside the default.
 */
async function checkModelPaths(root) {
  const wall = "~/.config/opencode/pstack.models.json";
  let checked = 0;
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    for (const file of await walkMarkdown(path.join(root, entry.name))) {
      const text = await readFile(file, "utf8");
      const lines = text.split(/\r?\n/);
      for (let i = 0; i < lines.length; i += 1) {
        if (!lines[i].includes(wall)) continue;
        checked += 1;
        if (!lines[i].includes("PSTACK_MODELS_FILE") || !lines[i].includes("XDG_CONFIG_HOME")) {
          errors.push(
            `models: ${path.relative(root, file)}:${i + 1} hardcodes ${wall} without explaining PSTACK_MODELS_FILE and XDG_CONFIG_HOME`,
          );
        }
      }
    }
  }
  return checked;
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
  await checkSkillRegistration();
  await checkRouting(root);
  await checkTypescriptTrigger(root);
  await checkHarness(root);
  await checkAutopilotFull();
  await checkWorktreeCleanup();
  await checkHelpExamples(root);
  await checkAgents();
  await checkPotetoAgent();
  await checkAgentSkillPaths();
  await checkSkillCommands();
  await checkModels();
  await checkPlaybookRoutes();
  await checkSpawnScope();
  await checkPotetoSubagents();
  const pathMentions = await checkModelPaths(root);
  console.log(`model paths: ${pathMentions} default-path mention(s), each explaining env overrides`);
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
