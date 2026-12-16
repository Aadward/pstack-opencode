import { spawn, spawnSync } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

const root = process.cwd();

function findOpencode() {
  const candidates = [
    process.env.OPENCODE_BIN,
    "opencode",
    process.env.LOCALAPPDATA &&
      path.join(process.env.LOCALAPPDATA, "Programs", "@opencode-aidesktop", "resources", "opencode-cli.exe"),
  ].filter(Boolean);
  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ["--version"], { encoding: "utf8", timeout: 15000 });
    if (!probe.error && probe.status === 0) return { bin: candidate, version: probe.stdout.trim() };
  }
  throw new Error("OpenCode CLI not found; set OPENCODE_BIN to an OpenCode >= 2.4 binary");
}

const { bin, version } = findOpencode();
console.log("opencode:", version, `(${bin})`);

function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

const temp = await mkdtemp(path.join(os.tmpdir(), "pstack-69-runtime-"));
const config = path.join(temp, "config");
const data = path.join(temp, "data");
const state = path.join(temp, "state");
const cache = path.join(temp, "cache");
const home = path.join(temp, "home");
const project = path.join(temp, "project");
for (const dir of [config, data, state, cache, home, project]) await mkdir(dir, { recursive: true });
await mkdir(path.join(config, "opencode", "plugins"), { recursive: true });
await writeFile(
  path.join(config, "opencode", "plugins", "pstack.ts"),
  `export { default } from ${JSON.stringify(pathToFileURL(path.join(root, "src", "index.ts")).href)};\n`,
);
await writeFile(path.join(config, "opencode", "opencode.json"), `${JSON.stringify({ plugins: [] }, null, 2)}\n`);

const port = await freePort();
const env = {
  ...process.env,
  XDG_CONFIG_HOME: config,
  XDG_DATA_HOME: data,
  XDG_STATE_HOME: state,
  XDG_CACHE_HOME: cache,
  HOME: home,
  USERPROFILE: home,
  PSTACK_DEBUG: "1",
};
const child = spawn(bin, ["serve", "--hostname", "127.0.0.1", "--port", String(port)], {
  cwd: project,
  env,
  windowsHide: true,
});
let stdout = "";
let stderr = "";
child.stdout.on("data", (chunk) => {
  stdout += chunk;
});
child.stderr.on("data", (chunk) => {
  stderr += chunk;
});

let url;
let password;
const waitStart = Date.now();
while (!(url && password)) {
  const listening = /server listening on (http:\/\/\S+)/.exec(stdout);
  const secret = /server password (\S+)/.exec(stdout);
  if (listening) url = listening[1];
  if (secret) password = secret[1];
  if (child.exitCode !== null) throw new Error(`opencode serve exited early:\n${stdout}\n${stderr}`);
  if (Date.now() - waitStart > 30000) throw new Error(`opencode serve did not start:\n${stdout}\n${stderr}`);
  await new Promise((resolve) => setTimeout(resolve, 100));
}

const auth = `Basic ${Buffer.from(`opencode:${password}`).toString("base64")}`;
async function api(route, init = {}) {
  const response = await fetch(`${url}${route}`, {
    ...init,
    headers: {
      authorization: auth,
      "content-type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  const text = await response.text();
  let body = text;
  try {
    body = text ? JSON.parse(text) : undefined;
  } catch {}
  return { status: response.status, body };
}

let sessionID;
let skillMessage;
let userMessage;
try {
  const locationQuery = `location[directory]=${encodeURIComponent(project)}`;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const listed = await api(`/api/command?${locationQuery}`);
    const names = (listed.body?.data ?? []).map((command) => command.name);
    if (names.includes("pstack") && names.includes("pstack-setup")) {
      ready = true;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  if (!ready) throw new Error(`pstack commands did not register:\n${stdout}\n${stderr}`);

  const created = await api("/api/session", {
    method: "POST",
    body: JSON.stringify({ title: "issue-69 runtime acceptance", location: { directory: project } }),
  });
  if (created.status !== 200) throw new Error(`session create failed: ${created.status} ${JSON.stringify(created.body)}`);
  sessionID = created.body.data.id;

  const text = "/pstack repro <bug> first. if there's a cheap test path, @tdd it. then fix and rerun.";
  const index = text.indexOf("@tdd");
  const invoked = await api(`/api/session/${encodeURIComponent(sessionID)}/command`, {
    method: "POST",
    body: JSON.stringify({
      name: "pstack",
      text,
      skills: [{ id: "tdd", mention: { start: index, end: index + 4, text: "@tdd" } }],
      delivery: "steer",
    }),
  });
  if (invoked.status !== 204) {
    throw new Error(`command failed: ${invoked.status} ${JSON.stringify(invoked.body)}`);
  }

  const deadline = Date.now() + 15000;
  let attachedSkill;
  while (Date.now() < deadline) {
    const context = await api(`/api/session/${encodeURIComponent(sessionID)}/context`);
    const messages = context.body?.data ?? [];
    userMessage = messages.find((message) => message.type === "user");
    attachedSkill = userMessage?.skills?.find((skill) => skill.id === "tdd");
    skillMessage = messages.find((message) => message.type === "skill" && message.skill === "tdd");
    if (attachedSkill?.text || skillMessage || messages.some((message) => message.type === "idle")) break;
    await new Promise((resolve) => setTimeout(resolve, 150));
  }

  console.log("session:", sessionID);
  console.log("user message text:", JSON.stringify(userMessage?.text));
  console.log("activated skill:", JSON.stringify(attachedSkill && {
    id: attachedSkill.id,
    name: attachedSkill.name,
    mention: attachedSkill.mention,
    textPrefix: attachedSkill.text?.slice(0, 80),
  }));
  if (!userMessage) throw new Error("user message was not persisted");
  if (!attachedSkill?.text && !skillMessage) {
    throw new Error("tdd skill was not activated by /pstack ... @tdd");
  }
  const skillText = attachedSkill?.text ?? skillMessage?.text ?? "";
  if (!skillText.includes('<skill_content name="tdd">')) {
    throw new Error("activated tdd skill content missing from persisted message");
  }
  if (attachedSkill?.mention) {
    const { start, end, text: mentionText } = attachedSkill.mention;
    if (userMessage.text.slice(start, end) !== "@tdd" || mentionText !== "@tdd") {
      throw new Error(`remapped mention does not point at @tdd: ${JSON.stringify(attachedSkill.mention)}`);
    }
  }
  console.log("PASS: /pstack ... @tdd activated the tdd skill at runtime");
} catch (error) {
  console.error("server stdout:\n" + stdout);
  console.error("server stderr:\n" + stderr);
  throw error;
} finally {
  child.kill();
  await new Promise((resolve) => setTimeout(resolve, 500));
  await rm(temp, { recursive: true, force: true }).catch(() => {});
}
process.exit(0);
