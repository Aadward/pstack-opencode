#!/usr/bin/env node
// Pull pstack from upstream into ./skills, normalize it, then re-apply ./overrides.
//
//   node scripts/import.mjs --ref main
//   node scripts/import.mjs --src <path to pstack dir>
//
// The import is reproducible: pstack.json records the upstream commit, the only
// transform is dropping Cursor-only frontmatter, and every hand edit lives in
// overrides/ so a re-import cannot lose it.

import { cp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UPSTREAM_REPO = "https://github.com/cursor/plugins.git";
const UPSTREAM_SUBDIR = "pstack";
const DROP_KEYS = new Set(["icon", "color", "paths"]);
/** Upstream's own test fixtures. Not needed at runtime; keeps the package small. */
const SKIP = new Set([path.join("statechart", "scripts", "test")]);

function args(argv) {
  const out = { src: null, ref: "main", sha: null, pluginVersion: null };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === "--src") out.src = argv[++i];
    else if (argv[i] === "--ref") out.ref = argv[++i];
    else if (argv[i] === "--sha") out.sha = argv[++i];
    else if (argv[i] === "--plugin-version") out.pluginVersion = argv[++i];
    else if (argv[i] === "--help" || argv[i] === "-h") {
      console.log("usage: node scripts/import.mjs [--src <pstack dir>] [--ref <git ref>] [--sha <commit>] [--plugin-version <semver>]");
      process.exit(0);
    } else throw new Error(`unknown argument: ${argv[i]}`);
  }
  return out;
}

function checkout(ref) {
  const work = path.join(ROOT, ".upstream");
  const repo = path.join(work, "cursor-plugins");
  if (!existsSync(repo)) {
    mkdirSync(work);
    execFileSync("git", ["clone", "--quiet", "--filter=blob:none", "--no-checkout", "--depth", "1", "--branch", ref, UPSTREAM_REPO, repo], { stdio: "inherit" });
    execFileSync("git", ["-C", repo, "sparse-checkout", "init", "--cone"]);
    execFileSync("git", ["-C", repo, "sparse-checkout", "set", UPSTREAM_SUBDIR]);
    execFileSync("git", ["-C", repo, "checkout", "--quiet"]);
  }
  const sha = execFileSync("git", ["-C", repo, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
  return { dir: path.join(repo, UPSTREAM_SUBDIR), sha };
}

/** Drop Cursor-only keys from SKILL.md frontmatter; leave every other byte alone. */
function strip(text) {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) return { text: normalized, dropped: [] };

  const end = normalized.indexOf("\n---", 4);
  if (end === -1) return { text: normalized, dropped: [] };

  const head = normalized.slice(4, end).split("\n");
  const dropped = [];
  const kept = head.filter((line) => {
    const match = /^([A-Za-z0-9_-]+)\s*:/.exec(line);
    if (!match) return true;
    if (!DROP_KEYS.has(match[1])) return true;
    dropped.push(match[1]);
    return false;
  });

  return { text: `---\n${kept.join("\n")}${normalized.slice(end)}`, dropped };
}

async function copySkills(from, to, dropped) {
  const entries = await readdir(from, { withFileTypes: true });
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const source = path.join(from, entry.name);
    const target = path.join(to, entry.name);
    await cp(source, target, {
      recursive: true,
      filter: (file) => {
        const rel = path.relative(from, file);
        for (const skip of SKIP) {
          if (rel === skip || rel.startsWith(skip + path.sep)) return false;
        }
        return true;
      },
    });
  }

  async function walk(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(file);
      } else if (entry.name === "SKILL.md") {
        const raw = await readFile(file, "utf8");
        const { text, dropped: keys } = strip(raw);
        if (keys.length) {
          dropped[path.relative(to, file)] = keys;
          await writeFile(file, text);
        } else if (text !== raw) {
          await writeFile(file, text);
        }
      }
    }
  }
  await walk(to);
}

async function walkFiles(dir) {
  const files = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) files.push(...(await walkFiles(full)));
    else if (entry.isFile()) files.push(full);
  }
  return files;
}

/** Skills that do not exist upstream, kept beside the import so provenance stays explicit. */
async function applyExtras() {
  const extras = path.join(ROOT, "extras", "skills");
  if (!existsSync(extras)) return [];

  const applied = [];
  for (const entry of await readdir(extras, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const source = path.join(extras, entry.name);
    const target = path.join(ROOT, "skills", entry.name);
    await mkdir(target, { recursive: true });
    await cp(source, target, { recursive: true });
    applied.push(entry.name);
  }
  return applied;
}

async function readExtraSources() {
  try {
    return JSON.parse(await readFile(path.join(ROOT, "extras", "sources.json"), "utf8"));
  } catch {
    return {};
  }
}

async function applyOverrides() {
  const overrides = path.join(ROOT, "overrides", "skills");
  if (!existsSync(overrides)) return [];

  const applied = [];
  for (const entry of await readdir(overrides, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const source = path.join(overrides, entry.name);
    const target = path.join(ROOT, "skills", entry.name);
    await mkdir(target, { recursive: true });
    await cp(source, target, { recursive: true });
    for (const file of await walkFiles(source)) {
      applied.push(path.relative(ROOT, path.join(target, path.relative(source, file))));
    }
  }
  return applied;
}

async function main() {
  const { src, ref, sha, pluginVersion } = args(process.argv.slice(2));
  const upstream = src
    ? { dir: path.resolve(src), sha: sha ?? "local" }
    : checkout(ref);

  await rm(path.join(ROOT, "skills"), { recursive: true, force: true });
  await mkdir(path.join(ROOT, "skills"), { recursive: true });

  const dropped = {};
  const sourceSkills = existsSync(path.join(upstream.dir, "skills"))
    ? path.join(upstream.dir, "skills")
    : upstream.dir;
  await copySkills(sourceSkills, path.join(ROOT, "skills"), dropped);
  const extras = await applyExtras();
  const extraSources = await readExtraSources();
  const overridden = await applyOverrides();

  let manifest = {};
  try {
    manifest = JSON.parse(await readFile(path.join(upstream.dir, ".cursor-plugin", "plugin.json"), "utf8"));
  } catch {}

  const record = {
    name: "opencode-pstack",
    upstream: {
      repo: "https://github.com/cursor/plugins",
      path: "pstack",
      ref,
      commit: upstream.sha,
      pluginVersion: pluginVersion ?? manifest.version,
      license: "MIT",
      author: "Lauren Tan",
    },
    skills: (await readdir(path.join(ROOT, "skills"), { withFileTypes: true })).filter((e) => e.isDirectory()).length,
    frontmatterKeysDropped: dropped,
    overridden,
    extras,
    extraSources,
    excluded: [...SKIP],
  };

  // A re-import that changes nothing must not dirty pstack.json with a new timestamp.
  const manifestPath = path.join(ROOT, "pstack.json");
  let importedAt = new Date().toISOString();
  try {
    const previous = JSON.parse(await readFile(manifestPath, "utf8"));
    const { importedAt: previousImportedAt, ...previousRest } = previous;
    if (previousImportedAt && JSON.stringify(previousRest) === JSON.stringify(record)) {
      importedAt = previousImportedAt;
    }
  } catch {}

  await writeFile(
    manifestPath,
    JSON.stringify({ name: record.name, upstream: record.upstream, importedAt, ...record }, null, 2) + "\n",
  );

  console.log(`imported ${upstream.sha.slice(0, 7)} -> ${path.join(ROOT, "skills")}`);
  console.log(`overrides applied: ${overridden.length}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
