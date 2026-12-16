import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";

const root = process.cwd();
const temp = await mkdtemp(path.join(os.tmpdir(), "pstack-verify-69-"));
const skills = path.join(temp, "skills");
await cp(path.join(root, "skills"), skills, { recursive: true });
await cp(path.join(root, "README.md"), path.join(temp, "README.md"));
const recipe = path.join(skills, "poteto-help", "references", "recipes.md");
const original = await readFile(recipe, "utf8");
const target = "@tdd it. then fix and rerun.";
if (!original.includes(target)) throw new Error("fixture recipe line changed; update the regression fixture");

const cases = [
  {
    name: "bare tdd replacing @tdd in a /pstack recipe",
    mutate: (text) => text.replace(target, "tdd it. then fix and rerun."),
    expected: 'must name @tdd',
  },
  {
    name: "bare tdd mid-sentence inside a /pstack example",
    mutate: (text) => `${text}\n- \`/pstack repro bug using tdd\`\n`,
    expected: 'skill invocation "/pstack repro bug using tdd" must name @tdd',
  },
];

try {
  for (const fixture of cases) {
    await writeFile(recipe, fixture.mutate(original));
    const result = spawnSync(process.execPath, [path.join(root, "scripts", "verify.mjs"), "--root", skills], {
      encoding: "utf8",
    });
    const output = `${result.stdout}\n${result.stderr}`;
    if (result.status === 0) {
      throw new Error(`verify passed even though ${fixture.name}`);
    }
    if (!output.includes(fixture.expected)) {
      throw new Error(`verify failed for a different reason on ${fixture.name}:\n${output}`);
    }
    const errorLine = result.stderr
      .split(/\r?\n/)
      .find((line) => line.startsWith("error:") && line.includes(fixture.expected));
    console.log(`ok - ${fixture.name}`);
    console.log(`  ${errorLine}`);
  }
  console.log("PASS: verify catches bare skill names inside /pstack examples");
} finally {
  await rm(temp, { recursive: true, force: true });
}
