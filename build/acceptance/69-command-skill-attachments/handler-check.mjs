import assert from "node:assert/strict";
import { runPstackCommand, runSetupCommand, taskText } from "../../../src/command.ts";

function captureDeps() {
  const calls = { switchAgent: [], synthetic: [], prompt: [] };
  return {
    calls,
    deps: {
      switchAgent: async (input) => calls.switchAgent.push(input),
      synthetic: async (input) => calls.synthetic.push(input),
      prompt: async (input) => calls.prompt.push(input),
    },
  };
}

const task = "/pstack repro <bug> first. if there's a cheap test path, @tdd it. then fix and rerun.";
assert.equal(
  taskText(task),
  "repro <bug> first. if there's a cheap test path, @tdd it. then fix and rerun.",
);

const tddIndex = task.indexOf("@tdd");
const bugIndex = task.indexOf("repro");
const agentIndex = task.indexOf("then");
const prompt = {
  text: task,
  files: [
    {
      uri: "file:///tmp/repro.ts",
      mention: { start: bugIndex, end: bugIndex + 5, text: "repro" },
    },
  ],
  agents: [
    {
      name: "pstack-code",
      mention: { start: agentIndex, end: agentIndex + 4, text: "then" },
    },
  ],
  skills: [
    {
      id: "tdd",
      mention: { start: tddIndex, end: tddIndex + 4, text: "@tdd" },
    },
  ],
};

const pstack = captureDeps();
await runPstackCommand(pstack.deps, {
  sessionID: "ses_handler",
  prompt,
  delivery: "steer",
});

assert.deepEqual(pstack.calls.switchAgent, [{ sessionID: "ses_handler", agent: "pstack-mode" }]);
assert.equal(pstack.calls.prompt.length, 1);
const sent = pstack.calls.prompt[0];
assert.equal(sent.sessionID, "ses_handler");
assert.equal(sent.delivery, "steer");
assert.equal(sent.text, taskText(task));
assert.equal(sent.skills?.length, 1);
assert.equal(sent.skills[0].id, "tdd");

for (const [label, sentItem, expected] of [
  ["skill", sent.skills[0], "@tdd"],
  ["file", sent.files[0], "repro"],
  ["agent", sent.agents[0], "then"],
]) {
  const mention = sentItem.mention;
  assert.ok(mention, `${label} mention missing`);
  assert.equal(sent.text.slice(mention.start, mention.end), expected, `${label} mention offset`);
  assert.equal(mention.text, expected, `${label} mention text`);
}

const setupTask = "/pstack-setup keep the setup brief @tdd";
const setupIndex = setupTask.indexOf("@tdd");
const setup = captureDeps();
await runSetupCommand(
  setup.deps,
  {
    sessionID: "ses_setup",
    prompt: {
      text: setupTask,
      skills: [
        {
          id: "tdd",
          mention: { start: setupIndex, end: setupIndex + 4, text: "@tdd" },
        },
      ],
    },
    delivery: "queue",
  },
  { skill: "C:/pstack/skills/setup-pstack/SKILL.md", modelsFile: "C:/pstack/pstack.models.json" },
);

assert.deepEqual(setup.calls.switchAgent, [{ sessionID: "ses_setup", agent: "pstack-mode" }]);
assert.equal(setup.calls.prompt.length, 1);
const setupSent = setup.calls.prompt[0];
assert.equal(setupSent.delivery, "queue");
assert.equal(setupSent.skills?.length, 1);
assert.equal(setupSent.skills[0].id, "tdd");
const setupMention = setupSent.skills[0].mention;
assert.ok(setupMention, "setup skill mention missing");
assert.equal(setupSent.text.slice(setupMention.start, setupMention.end), "@tdd");
assert.equal(setupMention.text, "@tdd");

console.log("/pstack text:", sent.text);
console.log("/pstack skill:", JSON.stringify(sent.skills));
console.log("/pstack file mention:", JSON.stringify(sent.files[0].mention));
console.log("/pstack agent mention:", JSON.stringify(sent.agents[0].mention));
console.log("/pstack-setup skill:", JSON.stringify(setupSent.skills));
console.log("PASS");
