import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";

const files = ["skills/poteto-help/references/recipes.md", "skills/poteto-help/references/prompting.md"];
const skillIds = new Set(
  (await readdir("skills", { withFileTypes: true }))
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name),
);
const expected = {
  "skills/poteto-help/references/recipes.md": [
    "in-your-own-words", "sharpen", "reframe", "how", "why", "recall", "teach",
    "verify-<app>", "tdd", "architect", "arena", "interrogate", "no-prose",
    "create-formal-verification-skill", "maintain-formal-verification-skill",
    "swarm", "show-me-your-work", "ketchup", "reflect", "bro",
  ],
  "skills/poteto-help/references/prompting.md": ["recall", "how", "why", "teach"],
};
const failures = [];

for (const file of files) {
  const text = await readFile(file, "utf8");
  if (/naming a skill is what loads it|no name below needs a slash/.test(text)) {
    failures.push(`${file}: stale skill-loading wording remains`);
  }
  const found = new Set();
  for (const match of text.matchAll(/@([a-z0-9]+(?:-[a-z0-9]+)*(?:-<[^>]+>)?)/g)) {
    const id = match[1];
    found.add(id);
    if (/^verify-<[^>]+>$/.test(id)) continue;
    if (!skillIds.has(id) || !existsSync(`skills/${id}/SKILL.md`)) {
      failures.push(`${file}: @${id} does not resolve to a skill`);
    }
  }
  for (const id of expected[file]) {
    if (!found.has(id)) failures.push(`${file}: missing @${id}`);
  }
  for (const match of text.matchAll(/`([^`]*)`/g)) {
    const code = match[1];
    const slash = /^\/([a-z][a-z0-9-]*)/.exec(code);
    if (slash && slash[1] !== "pstack" && slash[1] !== "pstack-setup") {
      failures.push(`${file}: /${slash[1]} is not a registered slash command`);
    }
    if (code.startsWith("/") || code.startsWith("@")) continue;
    const first = code.split(/\s+/)[0];
    if (skillIds.has(first)) failures.push(`${file}: bare skill invocation "${code}" needs @${first}`);
  }
  console.log(`${file}: ${[...found].map((id) => `@${id}`).join(" ")}`);
}

if (failures.length) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exit(1);
}
console.log("PASS");
