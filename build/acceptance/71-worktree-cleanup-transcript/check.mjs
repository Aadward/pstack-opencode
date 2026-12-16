import { readFile } from "node:fs/promises";
import { renderSessions, renderTranscript } from "../../../src/transcript.ts";

const failures = [];
const expect = (condition, message) => {
  if (!condition) failures.push(message);
};

// What pstack_transcript({ list: true }) actually exposes: id, last-updated, title.
const listed = renderSessions([
  { id: "ses_test", title: "pstack code", updated: "2026-12-16T01:02:00.000Z" },
]);
console.log("list output:", JSON.stringify(listed));
expect(
  listed.split("\n")[1] === "- ses_test 2026-12-16T01:02 pstack code",
  "renderSessions no longer exposes exactly id, timestamp, title",
);
expect(
  !/\b(?:ongoing|running|active|cwd|directory)\b/i.test(listed),
  "session list unexpectedly exposes status or working-directory fields",
);

// What pstack_transcript({ session_id }) exposes: rendered messages, including tool-call inputs.
const transcript = renderTranscript(
  [
    { type: "assistant", content: [{ type: "text", text: "Checked /tmp/wt/issue-71" }] },
    {
      type: "tool-call",
      content: [{ type: "tool-call", tool: "pstack_spawn", input: { directory: "/tmp/wt/sibling" } }],
    },
  ],
  "ses_test",
);
console.log("transcript output:", JSON.stringify(transcript));
expect(transcript.includes("Checked /tmp/wt/issue-71"), "transcript omitted a text path mention");
expect(
  transcript.includes('[pstack_spawn] {"directory":"/tmp/wt/sibling"}'),
  "transcript omitted a tool-call path mention",
);

const playbook = await readFile("skills/poteto-mode/playbooks/worktree-cleanup.md", "utf8");
for (const [pattern, label] of [
  [/\bongoing\b/i, "still asks for undecidable ongoing status"],
  [/never show up in the audit/i, "keeps the false audit claim"],
  [/pinned|sidebar|newest chat|transcript scan|LAST_CHAT|verify-recent-chat/i, "contains retired terminology"],
]) {
  expect(!pattern.test(playbook), label);
}
for (const needle of [
  "`pstack_transcript({ list: true })`",
  "`pstack_transcript({ session_id })`",
  "id, last-updated timestamp, and title",
  "no running status or working directory",
  "the listed timestamp and title of each session",
  "every worktree path or branch name the rendered messages mention",
  "Keep a candidate and report it as possibly in use",
  "ambiguous or truncated",
  "modified in the last 4 days",
  "`RECENT=yes`",
  "`wip:N`",
  "`scratch:N`",
  "`git worktree remove --force <path>`",
  "ordinary `git worktree list` entries, so the audit lists them",
  "no session title or transcript mentions",
  "default spawn title is only `pstack <role>`",
]) {
  expect(playbook.includes(needle), `playbook missing: ${needle}`);
}

if (failures.length) {
  for (const failure of failures) console.error(`FAIL: ${failure}`);
  process.exit(1);
}
console.log("playbook: observable fields only, conservative hold criteria, corrected audit wording, safety/mtime rules intact");
console.log("PASS");
