import { mkdtemp, readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import plugin from "../../../src/index.ts";

const dir = await mkdtemp(path.join(os.tmpdir(), "pstack-ts-trigger-"));
process.env.PSTACK_MODELS_FILE = path.join(dir, "pstack.models.json");

function makeEditor() {
  const items = new Map();
  return {
    items,
    get: (id) => items.get(id),
    add: (item) => items.set(item.id ?? item.name, item),
    update: (id, update) => {
      const item = items.get(id) ?? { id };
      update(item);
      items.set(id, item);
    },
    remove: (id) => items.delete(id),
    list: () => [...items.values()],
  };
}

let skillEditor;
const ctx = {
  app: { version: "2.5.1" },
  location: { directory: process.cwd() },
  model: { list: async () => ({ data: [] }) },
  skill: {
    transform: async (callback) => {
      skillEditor = makeEditor();
      await callback(skillEditor);
      return { dispose: async () => {} };
    },
    list: async () => ({ data: [] }),
  },
  agent: {
    transform: async (callback) => {
      await callback(makeEditor());
      return { dispose: async () => {} };
    },
  },
  command: {
    transform: async (callback) => {
      await callback(makeEditor());
      return { dispose: async () => {} };
    },
  },
  tool: {
    transform: async (callback) => {
      await callback(makeEditor());
      return { dispose: async () => {} };
    },
  },
  permission: {
    hook: async () => ({ dispose: async () => {} }),
  },
};

await plugin.setup(ctx);

const skills = skillEditor.items;
if (skills.size !== 61) throw new Error(`expected 61 registered skills, got ${skills.size}`);

const visible = [...skills.values()].filter((skill) => skill.autoinvoke).map((skill) => skill.id);
if (visible.length !== 0) {
  throw new Error(`expected every skill hidden, got autoinvokable ${JSON.stringify(visible)}`);
}

for (const [id, skill] of skills) {
  if (skill.autoinvoke !== false) {
    throw new Error(`${id} has autoinvoke=${skill.autoinvoke}`);
  }
}

const ts = skills.get("typescript-best-practices");
if (!ts.content.includes("# TypeScript best practices")) throw new Error("typescript skill body missing");
if (!ts.path.endsWith(path.join("skills", "typescript-best-practices", "SKILL.md"))) {
  throw new Error(`unexpected skill path: ${ts.path}`);
}
const tsSource = await readFile(ts.path, "utf8");
if (!/^disable-model-invocation:\s*true$/m.test(tsSource)) {
  throw new Error("typescript-best-practices frontmatter must keep disable-model-invocation: true");
}

const mode = skills.get("poteto-mode").content;
if (!mode.includes("../typescript-best-practices/SKILL.md") || !mode.includes(".tsx")) {
  throw new Error("poteto-mode does not route .ts/.tsx work to typescript-best-practices");
}

const harness = skills.get("pstack-harness").content;
for (const needle of ["no `paths` field", "@typescript-best-practices", "../typescript-best-practices/SKILL.md"]) {
  if (!harness.includes(needle)) throw new Error(`pstack-harness missing capability note: ${needle}`);
}

console.log("registered skills:", skills.size);
console.log("model-invocable skills:", JSON.stringify(visible), "(all autoinvoke=false)");
console.log("typescript skill path:", ts.path);
console.log("poteto-mode route: .ts/.tsx -> ../typescript-best-practices/SKILL.md");
console.log("pstack-harness: documents no paths frontmatter and manual route");
console.log("PASS");
process.exit(0);
