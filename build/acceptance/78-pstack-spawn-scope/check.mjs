import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import plugin from "../../../src/index.ts";

const temp = await mkdtemp(path.join(os.tmpdir(), "pstack-spawn-scope-"));
process.env.PSTACK_MODELS_FILE = path.join(temp, "pstack.models.json");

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

const hooks = {};
const toolEditor = makeEditor();
const sessionMessages = new Map();
const created = [];
let contextReads = 0;

const ctx = {
  app: { version: "2.5.1" },
  location: { directory: process.cwd() },
  model: { list: async () => ({ data: [] }) },
  skill: {
    transform: async (callback) => {
      await callback(makeEditor());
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
      await callback(toolEditor);
      return { dispose: async () => {} };
    },
  },
  session: {
    hook: async (name, callback) => {
      hooks[name] = callback;
      return { dispose: async () => {} };
    },
    context: async ({ sessionID }) => {
      contextReads += 1;
      return sessionMessages.get(sessionID) ?? [];
    },
    create: async (input) => {
      const child = { id: `child-${created.length + 1}`, ...input };
      created.push(child);
      sessionMessages.set(child.id, [
        { type: "assistant", content: [{ type: "text", text: "child report" }] },
      ]);
      return child;
    },
    prompt: async () => {},
    wait: async () => {},
    list: async () => [],
    switchAgent: async () => {},
    synthetic: async () => {},
  },
  permission: {
    hook: async () => ({ dispose: async () => {} }),
  },
};

const cleanup = await plugin.setup(ctx);
const spawnTool = toolEditor.get("pstack_spawn");
assert.ok(spawnTool, "pstack_spawn tool was not registered");

function freshTools() {
  return {
    pstack_spawn: { description: "spawn", input: {} },
    read: { description: "read", input: {} },
  };
}

function toolContext(sessionID, agent) {
  return {
    sessionID,
    agent,
    messageID: "msg",
    id: "call",
    progress: async () => {},
    signal: new AbortController().signal,
  };
}

async function contextHook(sessionID, agent) {
  const tools = freshTools();
  await hooks.context({
    sessionID,
    agent,
    tools,
    model: {},
    system: [],
    messages: [],
    options: {},
  });
  return tools;
}

function promptHook(sessionID, skills) {
  hooks.prompt({
    sessionID,
    messageID: "msg",
    prompt: { text: "hello", skills },
    delivery: "steer",
  });
}

try {
  // 1. Normal agent without explicit @poteto-mode: tool is hidden and execute is rejected.
  sessionMessages.set("normal", []);
  let tools = await contextHook("normal", "opencode");
  assert.equal("pstack_spawn" in tools, false, "normal session still exposes pstack_spawn");
  assert.equal("read" in tools, true, "normal session lost unrelated tools");
  await assert.rejects(
    () => spawnTool.execute({ role: "explore", brief: "trace it" }, toolContext("normal", "opencode")),
    /only available in pstack-mode or after explicit @poteto-mode activation/,
  );
  assert.equal(created.length, 0, "rejected spawn still created a child session");
  console.log("ok - normal opencode session hides pstack_spawn and rejects execute");

  // 2. Explicit @poteto-mode in the prompt upgrades the same session.
  promptHook("normal", [{ id: "poteto-mode" }]);
  tools = await contextHook("normal", "opencode");
  assert.equal("pstack_spawn" in tools, true, "@poteto-mode session still hides pstack_spawn");
  const spawned = await spawnTool.execute({ role: "explore", brief: "trace it" }, toolContext("normal", "opencode"));
  assert.equal(spawned.metadata.role, "explore");
  assert.equal(spawned.metadata.sessionID, "child-1");
  assert.match(spawned.content, /child report/);
  assert.equal(created.length, 1);
  assert.equal(created[0].agent, "pstack-explore");
  console.log("ok - explicit @poteto-mode prompt allows pstack_spawn in the same session");

  // 3. Another skill does not opt the session in.
  promptHook("other-skill", [{ id: "tdd" }]);
  tools = await contextHook("other-skill", "opencode");
  assert.equal("pstack_spawn" in tools, false, "non-poteto skill opted session into pstack_spawn");
  await assert.rejects(
    () => spawnTool.execute({ role: "explore", brief: "trace it" }, toolContext("other-skill", "opencode")),
    /only available in pstack-mode/,
  );
  console.log("ok - non-poteto skill attachment stays blocked");

  // 4. pstack-mode and pstack-* children keep the tool for nested fan-out.
  for (const agent of ["pstack-mode", "pstack-code", "pstack-reviewer"]) {
    tools = await contextHook(`agent-${agent}`, agent);
    assert.equal("pstack_spawn" in tools, true, `${agent} lost pstack_spawn`);
  }
  const nested = await spawnTool.execute({ role: "worker", brief: "verify it" }, toolContext("agent-child", "pstack-code"));
  assert.equal(nested.metadata.sessionID, "child-2");
  console.log("ok - pstack-mode and pstack-* children keep pstack_spawn");

  // 5. A resumed session recovers @poteto-mode activation from persisted messages.
  sessionMessages.set("resumed", [{ type: "user", skills: [{ id: "poteto-mode", name: "poteto-mode" }] }]);
  tools = await contextHook("resumed", "opencode");
  assert.equal("pstack_spawn" in tools, true, "resumed @poteto-mode session lost pstack_spawn");
  const resumed = await spawnTool.execute({ role: "judge", brief: "judge it" }, toolContext("resumed", "opencode"));
  assert.equal(resumed.metadata.sessionID, "child-3");
  console.log("ok - resumed session restores activation from persisted user skills");

  sessionMessages.set("resumed-skill", [{ type: "skill", skill: "poteto-mode" }]);
  tools = await contextHook("resumed-skill", "opencode");
  assert.equal("pstack_spawn" in tools, true, "resumed skill-event session lost pstack_spawn");
  console.log("ok - resumed session restores activation from persisted skill message");

  // 6. Persisted messages with only some other skill stay blocked.
  sessionMessages.set("stored-other", [{ type: "user", skills: [{ id: "tdd", name: "tdd" }] }]);
  tools = await contextHook("stored-other", "opencode");
  assert.equal("pstack_spawn" in tools, false, "stored non-poteto skill opted session in");
  await assert.rejects(
    () => spawnTool.execute({ role: "explore", brief: "trace it" }, toolContext("stored-other", "opencode")),
    /only available in pstack-mode/,
  );
  console.log("ok - persisted non-poteto skills stay blocked");

  console.log(`context history reads: ${contextReads}`);
  console.log("PASS: pstack_spawn scope");
} finally {
  await cleanup();
  await rm(temp, { recursive: true, force: true });
}
process.exit(0);
