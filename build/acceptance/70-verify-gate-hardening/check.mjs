import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const SKIP = new Set([".git", "node_modules", "build", ".github", ".upstream"]);
const failures = [];

function assert(condition, message) {
  if (!condition) failures.push(message);
}

function fixture() {
  const dir = mkdtempSync(path.join(os.tmpdir(), "pstack-issue-70-"));
  cpSync(ROOT, dir, {
    recursive: true,
    filter: (source) => {
      const rel = path.relative(ROOT, source);
      if (!rel) return true;
      return !SKIP.has(rel.split(path.sep)[0]);
    },
  });
  return dir;
}

function runVerify(dir) {
  return spawnSync(process.execPath, [path.join(dir, "scripts", "verify.mjs")], {
    cwd: dir,
    encoding: "utf8",
  });
}

function report(name, result, ok, detail) {
  if (ok) {
    console.log(`ok - ${name}`);
  } else {
    console.log(`FAIL - ${name}: ${detail}`);
    if (result) {
      console.log(`  exit=${result.status}`);
      if (result.stderr.trim()) console.log(`  stderr=${result.stderr.trim().split(/\r?\n/).join(" | ")}`);
    }
  }
}

// 1. Remove the question-denial sentence and every limitations bullet while keeping unrelated "question" prose.
{
  const dir = fixture();
  try {
    const file = path.join(dir, "skills", "pstack-harness", "SKILL.md");
    const lines = readFileSync(file, "utf8").split(/\r?\n/);
    const denial = lines.findIndex((line) => /subagents deny the `question` tool/.test(line));
    assert(denial !== -1, "harness fixture did not find the question denial sentence");
    if (denial !== -1) lines.splice(denial, 1);
    const heading = lines.findIndex((line) => line.trim() === "## What this harness does not have");
    assert(heading !== -1, "harness fixture did not find the limitations heading");
    let end = heading + 1;
    while (end < lines.length && !lines[end].startsWith("## ")) end += 1;
    let removed = 0;
    for (let i = heading + 1; i < end; i += 1) {
      if (/^\s*-\s+/.test(lines[i])) {
        lines[i] = "";
        removed += 1;
      }
    }
    const mutated = lines.join("\n");
    assert(removed === 6, `harness fixture expected 6 limitation bullets, removed ${removed}`);
    assert(/\bquestion\b/.test(mutated), "harness fixture should retain an unrelated question mention");
    writeFileSync(file, mutated);
    const result = runVerify(dir);
    const ok =
      result.status !== 0 &&
      result.stderr.includes("the question permission") &&
      result.stderr.includes("OpenCode tool limitations");
    report("harness fixture fails on missing question denial and limitation bullets", result, ok, "expected both coverage errors");
    if (ok) console.log(`  ${result.stderr.trim().split(/\r?\n/).join(" | ")}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// 2. Restore the VISIBLE entry-skill set in src/skills.ts.
{
  const dir = fixture();
  try {
    const file = path.join(dir, "src", "skills.ts");
    writeFileSync(file, `${readFileSync(file, "utf8")}\nconst VISIBLE = new Set(["pstack"]);\n`);
    const result = runVerify(dir);
    const ok = result.status !== 0 && result.stderr.includes("entry-skill injection") && result.stderr.includes("VISIBLE");
    report("VISIBLE restoration fails verify", result, ok, "expected entry-skill injection error");
    if (ok) console.log(`  ${result.stderr.trim().split(/\r?\n/).join(" | ")}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// 3. Inline editor.add({ id: "pstack", ... }) injection in src/index.ts.
{
  const dir = fixture();
  try {
    const file = path.join(dir, "src", "index.ts");
    const source = readFileSync(file, "utf8");
    const anchor = "seenSkills.add(skill.id);";
    assert(source.includes(anchor), "inline fixture anchor missing");
    const injected =
      `${anchor}\n` +
      `          if (skill.id === "pstack") {\n` +
      `            editor.add({\n` +
      `              id: "pstack",\n` +
      `              name: "pstack",\n` +
      `              description: "entry",\n` +
      `              path: skill.path,\n` +
      `              content: skill.content,\n` +
      `              autoinvoke: false,\n` +
      `            } as never);\n` +
      `          }`;
    writeFileSync(file, source.replace(anchor, injected));
    const result = runVerify(dir);
    const ok = result.status !== 0 && result.stderr.includes("inline pstack skill editor injection");
    report("inline pstack editor.add injection fails verify", result, ok, "expected inline injection error");
    if (ok) console.log(`  ${result.stderr.trim().split(/\r?\n/).join(" | ")}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// 4. Bare skill id inside a /pstack example while the same file mentions @tdd elsewhere.
{
  const dir = fixture();
  try {
    const file = path.join(dir, "skills", "poteto-help", "references", "recipes.md");
    const text = readFileSync(file, "utf8");
    assert(text.includes("@tdd"), "help fixture expected @tdd elsewhere in recipes.md");
    writeFileSync(file, `${text}\n- \`/pstack ... tdd it\`\n`);
    const result = runVerify(dir);
    const ok = result.status !== 0 && result.stderr.includes("must name @tdd");
    report("bare skill id inside /pstack example fails verify", result, ok, "expected must name @tdd error");
    if (ok) console.log(`  ${result.stderr.trim().split(/\r?\n/).join(" | ")}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// 5a. Markdown fenced TS readonly example must stay clean.
{
  const dir = fixture();
  try {
    const file = path.join(dir, "skills", "recall", "SKILL.md");
    const fence = ["", "```ts", "interface X { readonly owner: string; }", "```", ""].join("\n");
    writeFileSync(file, `${readFileSync(file, "utf8")}${fence}`);
    const result = runVerify(dir);
    const ok = result.status === 0 && result.stdout.includes("ok") && result.stdout.includes("port: 0 occurrence(s)");
    report("Markdown fenced TS readonly example stays clean", result, ok, "expected clean verify exit 0");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

// 5b. Original issue #47 probe must still fail.
{
  const dir = fixture();
  try {
    const file = path.join(dir, "skills", "recall", "SKILL.md");
    writeFileSync(file, `${readFileSync(file, "utf8")}\nin agent mode because readonly strips MCP access\n`);
    const result = runVerify(dir);
    const ok =
      result.status !== 0 &&
      result.stderr.includes("readonly-prose") &&
      result.stderr.includes("agent-mode");
    report("issue #47 readonly/agent-mode probe still fails verify", result, ok, "expected readonly-prose and agent-mode errors");
    if (ok) console.log(`  ${result.stderr.trim().split(/\r?\n/).join(" | ")}`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (failures.length) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exit(1);
}
console.log("PASS: issue #70 negative fixtures");
