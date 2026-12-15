import { mkdtemp, writeFile, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadModels, renderModels, spawnModel } from "../../../src/models.ts";
import { parseModel } from "../../../src/spawn.ts";

const dir = await mkdtemp(path.join(os.tmpdir(), "pstack-bug-fix-"));
const file = path.join(dir, "pstack.models.json");
await writeFile(
  file,
  JSON.stringify({
    roles: {
      "feature, refactoring": "opencode-go/feature-model",
      "bug-fix": "opencode-go/bug-fix-model#high",
    },
  }),
);
process.env.PSTACK_MODELS_FILE = file;

const available = [
  { providerID: "opencode-go", id: "feature-model" },
  { providerID: "opencode-go", id: "bug-fix-model", variants: ["high"] },
];
const config = await loadModels(available);
const table = renderModels(config);
const bugFixLine = table.split("\n").find((line) => line.startsWith("- bug-fix: "));
if (!bugFixLine) throw new Error("bug-fix row missing from rendered role table");

const route = bugFixLine.slice("- bug-fix: ".length).trim();
const delegated = parseModel(route);
const codeDefault = spawnModel(config, "code");
if (JSON.stringify(delegated) !== JSON.stringify({ providerID: "opencode-go", id: "bug-fix-model", variant: "high" })) {
  throw new Error(`delegation did not resolve bug-fix route: ${JSON.stringify(delegated)}`);
}
if (JSON.stringify(codeDefault) === JSON.stringify(delegated)) {
  throw new Error("bug-fix route unexpectedly matches code default");
}

const playbook = await readFile("skills/poteto-mode/playbooks/bug-fix.md", "utf8");
if (!playbook.includes('pstack_spawn({ role: "code", model })') || !playbook.includes("`bug-fix` route")) {
  throw new Error("bug-fix playbook does not read and pass the bug-fix route");
}

console.log("models file:", file);
console.log("rendered row:", bugFixLine);
console.log("delegated model:", JSON.stringify(delegated));
console.log("code default:", JSON.stringify(codeDefault));
console.log("playbook: passes pstack_spawn({ role: \"code\", model }) on the bug-fix route");
console.log("PASS");
