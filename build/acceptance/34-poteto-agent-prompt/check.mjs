import { readFile } from "node:fs/promises";
import path from "node:path";
import { briefWithContract } from "../../../src/spawn.ts";

const root = path.resolve("skills");
const worker = path.join(root, "poteto-mode", "worker.md");
const mode = path.join(root, "poteto-mode", "SKILL.md");
const harness = path.join(root, "pstack-harness", "SKILL.md");

for (const role of ["code", "judge", "worker", "explore", "reviewer"]) {
  const brief = "Do the task.";
  const kickoff = briefWithContract(root, role, brief);
  const lines = kickoff.split("\n");
  if (lines[0] !== `Read ${worker} before anything else.`) {
    throw new Error(`${role}: first line is not the worker contract: ${lines[0]}`);
  }
  if (!kickoff.includes(harness)) throw new Error(`${role}: missing pstack-harness path`);
  if (!kickoff.includes(mode)) throw new Error(`${role}: missing absolute poteto-mode/SKILL.md path`);
  if (!kickoff.includes("in full before doing any work")) {
    throw new Error(`${role}: missing read-in-full requirement`);
  }
  if (!kickoff.includes("Principles") || !kickoff.includes("principle-*")) {
    throw new Error(`${role}: missing Principles index or leaf skill navigation`);
  }
  if (!kickoff.endsWith(brief)) throw new Error(`${role}: brief is not preserved at the end`);
  console.log(`${role}: kickoff has worker first, harness path, and ${mode}`);
}

const comment = briefWithContract(root, "comment", "  Scope only.  ");
if (comment !== "Scope only.") throw new Error("comment: brief must pass through unchanged");
if (comment.includes(mode) || comment.includes(worker) || comment.includes(harness)) {
  throw new Error("comment: fixed persona must not receive the poteto-mode contract");
}
console.log("comment: fixed persona unchanged");

const agent = await readFile("agents/poteto-agent.md", "utf8");
for (const sentence of [
  "You are operating as poteto-mode's full agent style.",
  "Read the `poteto-mode` skill's `SKILL.md` in full before doing any work, including its inline Principles index.",
  "Use the absolute path your parent gave you.",
  "Your skill catalog hides this skill, so a missing catalog entry does not mean pstack is absent.",
  "If no such file exists, stop and tell your parent.",
  "Navigate to a leaf `principle-*` skill whenever you apply that principle.",
]) {
  if (!agent.includes(sentence)) throw new Error(`agents/poteto-agent.md missing: ${sentence}`);
}
const index = await readFile("src/index.ts", "utf8");
if (!index.includes('"poteto-agent.md"') || !index.includes("agent.instructions = potetoPrompt")) {
  throw new Error("src/index.ts does not wire agents/poteto-agent.md into the role instructions");
}
console.log("poteto-agent prompt: restored and wired as non-comment role instructions");
console.log("PASS");
