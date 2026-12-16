import { spawnSync } from "node:child_process";
import { access, cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { commentInstructions } from "../../../src/spawn.ts";

const repo = process.cwd();
const skillsRoot = path.join(repo, "skills");
const why = path.join(skillsRoot, "why", "SKILL.md");
const commentAgent = await readFile(path.join(repo, "agents", "comment-sicko.md"), "utf8");

if (commentAgent.includes("../skills/")) {
  throw new Error("agents/comment-sicko.md still contains a relative ../skills/ path");
}
if (!commentAgent.includes("`why` skill's `SKILL.md` at the absolute path in your instructions")) {
  throw new Error("agents/comment-sicko.md does not point the why skill at the injected absolute path");
}

const outside = await mkdtemp(path.join(os.tmpdir(), "pstack-comment-cwd-"));
try {
  process.chdir(outside);
  const instructions = commentInstructions(skillsRoot, commentAgent);
  if (!instructions.includes(why)) {
    throw new Error(`comment instructions do not contain absolute why skill path ${why}`);
  }
  if (instructions.includes("../skills/")) {
    throw new Error("comment instructions still contain a relative ../skills/ path");
  }
  const injected = instructions.split("\n").find((line) => line.includes("Read that absolute path"));
  const match = /at ([A-Za-z]:[\\/][^\s]+|\/[^\s]+)\. Read/.exec(injected ?? "");
  if (!match || !path.isAbsolute(match[1])) {
    throw new Error(`injected why skill path is not absolute: ${injected}`);
  }
  await access(match[1]);
  console.log(`outside cwd: ${outside}`);
  console.log(`comment instructions: load why skill from ${match[1]} (exists)`);
} finally {
  process.chdir(repo);
  await rm(outside, { recursive: true, force: true });
}

const noComments = await readFile(path.join(skillsRoot, "no-comments", "SKILL.md"), "utf8");
if (!noComments.includes("[`../why/SKILL.md`](../why/SKILL.md)")) {
  throw new Error("skills/no-comments/SKILL.md lost its skill-relative why link");
}
await access(path.join(skillsRoot, "why", "SKILL.md"));
console.log("no-comments: skill-relative why link intact");

const probeRoot = await mkdtemp(path.join(os.tmpdir(), "pstack-agent-guard-"));
try {
  for (const name of ["agents", "bin", "scripts", "skills", "src"]) {
    await cp(path.join(repo, name), path.join(probeRoot, name), { recursive: true });
  }
  await cp(path.join(repo, "pstack.json"), path.join(probeRoot, "pstack.json"));
  const probeAgent = path.join(probeRoot, "agents", "comment-sicko.md");
  await writeFile(probeAgent, `${await readFile(probeAgent, "utf8")}\nread ../skills/why/SKILL.md\n`);
  const guard = spawnSync(process.execPath, ["scripts/verify.mjs"], { cwd: probeRoot, encoding: "utf8" });
  const output = `${guard.stdout}\n${guard.stderr}`;
  if (guard.status === 0 || !output.includes('relative skill path "../skills/why/SKILL.md"')) {
    throw new Error(`verify guard did not reject a relative agent skill path:\n${output}`);
  }
  console.log("guard selftest: injected ../skills/why/SKILL.md rejected with exit 1");
} finally {
  await rm(probeRoot, { recursive: true, force: true });
}

console.log("PASS");
