import path from "node:path";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Plugin } from "@opencode/plugin";
import { loadSkills, splitFrontmatter } from "./skills.ts";
import { TRANSCRIPT_SCHEMA, renderSessions, renderTranscript, type TranscriptInput } from "./transcript.ts";
import { assess } from "./guard.ts";
import { runPstackCommand, runSetupCommand } from "./command.ts";
import { Report, describeDuplicates, type Duplicate } from "./doctor.ts";
import {
  agentModel,
  loadModels,
  modelsPath,
  renderModels,
  spawnModel,
  type AgentRole,
  type AvailableRoute,
  type ModelsConfig,
} from "./models.ts";
import {
  SPAWN_SCHEMA,
  briefWithContract,
  commentInstructions,
  lastAssistantText,
  parseModel,
  spawnAgentId,
  type SpawnInput,
} from "./spawn.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PACKAGE_ROOT = path.resolve(HERE, "..");
const SKILLS_ROOT = path.join(PACKAGE_ROOT, "skills");
const SETUP_SKILL = path.join(SKILLS_ROOT, "setup-pstack", "SKILL.md");

const MIN_VERSION: [number, number, number] = [2, 4, 0];

/** A readable failure beats a plugin that silently registers nothing. */
function assertSupported(version: string): void {
  const parts = version.split(".").map((part) => Number.parseInt(part, 10));
  const [major = 0, minor = 0, patch = 0] = parts;
  const [minMajor, minMinor, minPatch] = MIN_VERSION;
  const tooOld =
    major < minMajor ||
    (major === minMajor && minor < minMinor) ||
    (major === minMajor && minor === minMinor && patch < minPatch);

  if (tooOld) {
    throw new Error(
      `opencode-pstack requires OpenCode >= ${MIN_VERSION.join(".")}; this server is ${version}. ` +
        "Upgrade OpenCode or install an older opencode-pstack.",
    );
  }
}

const ROLES = [
  {
    id: "pstack-mode",
    mode: "primary",
    description:
      "pstack: routes a task to one of 22 playbooks, delegates to role subagents, and stops at the stated bar.",
    permissions: [{ action: "*", resource: "*", effect: "allow" }],
  },
  {
    id: "pstack-code",
    mode: "subagent",
    description:
      "pstack code role: implements features, refactors, bug fixes, perf work and hillclimbs. Reads the playbook it is given and stops at the stated bar.",
    permissions: [
      { action: "*", resource: "*", effect: "allow" },
      { action: "question", resource: "*", effect: "deny" },
    ],
  },
  {
    id: "pstack-judge",
    mode: "subagent",
    description:
      "pstack judgment and prose role: reviews designs, writes reviewer-facing prose, and settles calls that need taste rather than measurement.",
    permissions: [
      { action: "*", resource: "*", effect: "allow" },
      { action: "question", resource: "*", effect: "deny" },
    ],
  },
  {
    id: "pstack-worker",
    mode: "subagent",
    description:
      "pstack worker role: swarm slice worker and the default verifier. Proves a claim by running it, never by asserting it.",
    permissions: [
      { action: "*", resource: "*", effect: "allow" },
      { action: "question", resource: "*", effect: "deny" },
    ],
  },
  {
    id: "pstack-explore",
    mode: "subagent",
    description:
      "pstack read-only explorer: traces a subsystem and reports what it found without editing anything.",
    permissions: [
      { action: "*", resource: "*", effect: "allow" },
      { action: "edit", resource: "*", effect: "deny" },
      { action: "shell", resource: "*", effect: "deny" },
      { action: "question", resource: "*", effect: "deny" },
    ],
  },
  {
    id: "pstack-reviewer",
    mode: "subagent",
    description:
      "pstack reviewer: a read-only seat on an arena or interrogate panel. Attacks a diff and keeps only findings a run proves.",
    permissions: [
      { action: "*", resource: "*", effect: "allow" },
      { action: "edit", resource: "*", effect: "deny" },
      { action: "subagent", resource: "*", effect: "deny" },
      { action: "question", resource: "*", effect: "deny" },
    ],
  },
  {
    id: "pstack-comment",
    mode: "subagent",
    description:
      "pstack comment-sicko role: reviews comments and workaround code in the caller's scope, reports deletions and flags, and never edits application code.",
    permissions: [
      { action: "*", resource: "*", effect: "allow" },
      { action: "edit", resource: "*", effect: "deny" },
      { action: "question", resource: "*", effect: "deny" },
    ],
  },
] as const;

const AGENT_ROLE_IDS = new Set(["code", "judge", "worker", "explore", "reviewer", "comment"]);

function roleOf(agentId: string): AgentRole | undefined {
  const role = agentId.replace(/^pstack-/, "");
  return AGENT_ROLE_IDS.has(role) ? (role as AgentRole) : undefined;
}

/** Routes this session can actually run, which is the only dependable source for validation. */
async function availableRoutes(ctx: {
  location: { directory: string };
  model: {
    list(input?: { location?: { directory?: string } }): Promise<{
      data: ReadonlyArray<{
        id: string;
        modelID?: string;
        providerID: string;
        enabled?: boolean;
        variants?: ReadonlyArray<{ id: string }>;
      }>;
    }>;
  };
}): Promise<AvailableRoute[]> {
  const listed = await ctx.model.list({ location: { directory: ctx.location.directory } });
  return listed.data
    .filter((model) => model.enabled !== false)
    .map((model) => ({
      providerID: model.providerID,
      id: model.modelID ?? model.id,
      variants: (model.variants ?? []).map((variant) => variant.id),
    }));
}

/** A corrupt or unreadable models file must not take the plugin down with it. */
async function readModels(ctx: Parameters<typeof availableRoutes>[0]): Promise<ModelsConfig> {
  try {
    return await loadModels(await availableRoutes(ctx));
  } catch (error) {
    console.error(`[pstack] models: ${(error as Error).message}; every role inherits for now`);
    return { path: modelsPath(), present: false, roles: new Map(), issues: [], warnings: [] };
  }
}

function modeInstructions(root: string, models: ModelsConfig): string {
  const mode = path.join(root, "poteto-mode", "SKILL.md");
  const worker = path.join(root, "poteto-mode", "worker.md");
  return [
    "You are running pstack.",
    `The pstack skill tree is at ${root}.`,
    `The OpenCode binding is at ${path.join(root, "pstack-harness", "SKILL.md")}; read it once before the first delegated step.`,
    `Before the first non-trivial action in this session, read ${mode} in full and follow it, including its playbook routing.`,
    `Every non-comment delegation brief starts with: Read ${worker} before anything else.`,
    "Delegate with the pstack_spawn tool, not the native subagent tool, so the role's model and permissions apply.",
    "Proceed on reversible work and present the result. Pause only for a deploy, deleted data, a force-push to a shared branch, or a message to someone outside the run.",
    "Do not ask the user to configure anything. The stack is installed and active.",
    "",
    renderModels(models),
  ].join("\n");
}

/** Read a role prompt from agents/, falling back to a short copy if the file is missing. */
async function agentBody(file: string, fallback: string): Promise<string> {
  try {
    const raw = await readFile(path.join(PACKAGE_ROOT, "agents", file), "utf8");
    return splitFrontmatter(raw).body.trim();
  } catch {
    return fallback;
  }
}

function isPstackAgent(agent: string): boolean {
  return agent === "pstack-mode" || agent.startsWith("pstack-");
}

/** A session that explicitly activated poteto-mode keeps pstack_spawn even across plugin reloads. */
function hasPotetoActivation(messages: ReadonlyArray<unknown>): boolean {
  return messages.some((raw) => {
    const message = raw as {
      type?: unknown;
      skill?: unknown;
      skills?: ReadonlyArray<{ id?: unknown }>;
    };
    if (message?.type === "user") {
      return message.skills?.some((skill) => String(skill?.id) === "poteto-mode") ?? false;
    }
    if (message?.type === "skill") return String(message.skill) === "poteto-mode";
    return false;
  });
}

export default Plugin.define({
  id: "pstack",
  async setup(ctx) {
    assertSupported(ctx.app.version);

    const admin = new Report();
    const skills = await loadSkills(SKILLS_ROOT);
    const models = await readModels(ctx);
    const commentPrompt = commentInstructions(
      SKILLS_ROOT,
      await agentBody(
        "comment-sicko.md",
        "You are comment-sicko. Delete comments and flag workaround code in the caller's scope. Report only; never edit application code.",
      ),
    );
    const potetoPrompt = await agentBody(
      "poteto-agent.md",
      "You are operating as poteto-mode's full agent style. Read the `poteto-mode` skill's `SKILL.md` in full before doing any work, including its inline Principles index. If no such file exists, stop and tell your parent.",
    );
    const registrations: Array<{ dispose(): Promise<void> }> = [];
    const potetoSessions = new Set<string>();
    const checkedPotetoSessions = new Set<string>();
    const pendingPotetoChecks = new Map<string, Promise<boolean>>();

    async function sessionHasPotetoMode(sessionID: string): Promise<boolean> {
      if (potetoSessions.has(sessionID)) return true;
      if (checkedPotetoSessions.has(sessionID)) return false;
      const existing = pendingPotetoChecks.get(sessionID);
      if (existing) return existing;
      const pending = (async () => {
        try {
          const messages = await ctx.session.context({ sessionID });
          const active = hasPotetoActivation(messages);
          if (active) potetoSessions.add(sessionID);
          else checkedPotetoSessions.add(sessionID);
          return active;
        } catch {
          return false;
        } finally {
          pendingPotetoChecks.delete(sessionID);
        }
      })();
      pendingPotetoChecks.set(sessionID, pending);
      return pending;
    }

    async function maySpawn(agent: string, sessionID: string): Promise<boolean> {
      return isPstackAgent(agent) || (await sessionHasPotetoMode(sessionID));
    }

    for (const issue of models.issues) admin.add(`models: ${issue}`);
    for (const warning of models.warnings) admin.add(`models: ${warning}`);

    const seenSkills = new Set<string>();
    registrations.push(
      await ctx.skill.transform((editor) => {
        const duplicates: Duplicate[] = [];
        for (const skill of skills) {
          const existing = editor.get(skill.id);
          if (existing && !seenSkills.has(skill.id)) {
            duplicates.push({ id: skill.id, source: existing.path });
          }
          seenSkills.add(skill.id);

          const patch = {
            name: skill.name || skill.id,
            description: skill.description,
            path: skill.path,
            content: skill.content,
            autoinvoke: false,
          };

          if (existing && existing.path !== skill.path) {
            // Another root already claims this id. Replace it outright: an update can leave
            // the foreign path in place, and the path is what routing reads.
            editor.remove(skill.id);
            editor.add({ id: skill.id, ...patch } as never);
          } else if (existing) {
            editor.update(skill.id, (current) => Object.assign(current, patch));
          } else {
            editor.add({ id: skill.id, ...patch } as never);
          }
        }
        for (const line of describeDuplicates("skill", duplicates)) admin.add(line);
      }),
    );

    const seenAgents = new Set<string>();
    registrations.push(
      await ctx.agent.transform((editor) => {
        const duplicates: Duplicate[] = [];
        for (const role of ROLES) {
          if (editor.get(role.id) && !seenAgents.has(role.id)) duplicates.push({ id: role.id });
          seenAgents.add(role.id);

          const agentRole = roleOf(role.id);
          const route = agentRole ? agentModel(models, agentRole) : undefined;

          editor.update(role.id, (agent) => {
            agent.description = role.description;
            agent.mode = role.mode;
            agent.hidden = false;
            agent.permissions = role.permissions.map((rule) => ({ ...rule }));
            if (role.id === "pstack-mode") {
              agent.instructions = modeInstructions(SKILLS_ROOT, models);
            } else if (role.id === "pstack-comment") {
              agent.instructions = commentPrompt;
            } else {
              agent.instructions = potetoPrompt;
            }
            if (models.present) {
              if (route) agent.model = route as never;
              else delete (agent as { model?: unknown }).model;
            }
          });
        }
        for (const line of describeDuplicates("agent", duplicates)) admin.add(line);
      }),
    );

    registrations.push(
      await ctx.command.transform((editor) => {
        editor.add({
          name: "pstack",
          description:
            "Run pstack: route the task to a playbook, delegate to role subagents, and verify the result.",
          execute: async ({ sessionID, prompt, delivery }) => {
            await runPstackCommand(
              {
                switchAgent: (input) =>
                  ctx.session.switchAgent({ ...input, agent: input.agent as never }),
                synthetic: (input) => ctx.session.synthetic(input as never),
                prompt: (input) =>
                  ctx.session.prompt({
                    ...input,
                    delivery: input.delivery as never,
                  }),
              },
              { sessionID, prompt, delivery },
            );
          },
        });

        editor.add({
          name: "pstack-setup",
          description:
            "Optional: assign a model per pstack role. Writes one file, touches nothing else, and is never required to use pstack.",
          execute: async ({ sessionID, prompt, delivery }) => {
            await runSetupCommand(
              {
                switchAgent: (input) =>
                  ctx.session.switchAgent({ ...input, agent: input.agent as never }),
                synthetic: (input) => ctx.session.synthetic(input as never),
                prompt: (input) =>
                  ctx.session.prompt({
                    ...input,
                    delivery: input.delivery as never,
                  }),
              },
              { sessionID, prompt, delivery },
              { skill: SETUP_SKILL, modelsFile: models.path },
            );
          },
        });
      }),
    );

    registrations.push(
      await ctx.tool.transform((editor) => {
        editor.add({
          name: "pstack_spawn",
          description:
            "Spawn a pstack role subagent with an optional per-call model. Defaults to the role's configured model, then to the parent model, and blocks until the child reports unless background is true. Use it for every pstack delegation.",
          input: SPAWN_SCHEMA,
          options: { codemode: false },
          execute: async (raw, context) => {
            const input = raw as SpawnInput;
            if (!(await maySpawn(context.agent, context.sessionID))) {
              throw new Error(
                "pstack_spawn is only available in pstack-mode or after explicit @poteto-mode activation.",
              );
            }
            const current = await readModels(ctx);
            const model = input.model ? parseModel(input.model) : spawnModel(current, input.role);
            const directory = input.directory ?? ctx.location.directory;
            const child = await ctx.session.create({
              title: input.description ?? `pstack ${input.role}`,
              agent: spawnAgentId(input.role) as never,
              model: model as never,
              location: { directory },
              parentID: context.sessionID,
            });

            await ctx.session.prompt({
              sessionID: child.id,
              text: briefWithContract(SKILLS_ROOT, input.role, input.brief),
            });

            if (input.background) {
              return {
                content: [
                  `Spawned pstack ${input.role} as session ${child.id} in ${directory}.`,
                  "It runs in the background. Continue working, and read its later transcript with pstack_transcript({ session_id }).",
                ].join("\n"),
                metadata: { sessionID: child.id, role: input.role },
              };
            }

            await ctx.session.wait({ sessionID: child.id });
            const messages = await ctx.session.context({ sessionID: child.id });
            const report = lastAssistantText(messages as never);

            return {
              content: report || `pstack ${input.role} finished in session ${child.id} with no text report.`,
              metadata: { sessionID: child.id, role: input.role },
            };
          },
        });
      }),
    );

    registrations.push(
      await ctx.tool.transform((editor) => {
        editor.add({
          name: "pstack_transcript",
          description:
            "Read a session's chat history. Defaults to this session; pass session_id for a child or a prior run. Use list to see the sessions this server knows about.",
          input: TRANSCRIPT_SCHEMA,
          options: { codemode: false },
          execute: async (raw, context) => {
            const input = raw as TranscriptInput;
            if (input.list) {
              const listed = await ctx.session.list();
              const rows = (Array.isArray(listed) ? listed : (listed as { data?: unknown }).data) ?? [];
              return { content: renderSessions(rows as Array<Record<string, unknown>>) };
            }
            const sessionID = input.session_id ?? context.sessionID;
            const messages = await ctx.session.context({ sessionID });
            return {
              content: renderTranscript(messages as never, sessionID, {
                last: input.last,
                chars: input.chars,
              }),
            };
          },
        });
      }),
    );

    registrations.push(
      await ctx.session.hook("prompt", (event) => {
        if (event.prompt.skills?.some((skill) => String(skill.id) === "poteto-mode")) {
          potetoSessions.add(event.sessionID);
          checkedPotetoSessions.delete(event.sessionID);
        }
      }),
    );

    registrations.push(
      await ctx.session.hook("context", async (event) => {
        if (!(await maySpawn(event.agent, event.sessionID))) {
          delete event.tools["pstack_spawn"];
        }
      }),
    );

    registrations.push(
      await ctx.permission.hook("evaluate", (event) => {
        if (process.env.PSTACK_DEBUG) {
          console.error(
            `[pstack] evaluate action=${event.action} effect=${event.effect} resources=${event.resources.join(" | ")}`,
          );
        }
        if (event.effect !== "allow") return;
        const match = assess(event.action, event.resources);
        if (!match) return;
        if (process.env.PSTACK_DEBUG) {
          console.error(`[pstack] guard ask ${match.id}: ${match.resource}`);
        }
        event.effect = "ask";
        event.message = `pstack: ${match.message}. Confirm before running it.`;
      }),
    );

    admin.print("[pstack] doctor:");

    // Skill files load after plugin transforms, so a foreign copy of an id is only visible
    // once the loader is done. Check once, shortly after startup, and say where it came from.
    setTimeout(() => {
      void (async () => {
        try {
          const listed = await ctx.skill.list({ location: { directory: ctx.location.directory } });
          const ours = new Set(skills.map((skill) => skill.id));
          const foreign = listed.data.filter(
            (skill) => skill.path && ours.has(skill.id) && !skill.path.startsWith(SKILLS_ROOT),
          );
          if (!foreign.length) return;
          const sample = foreign
            .slice(0, 3)
            .map((skill) => skill.id)
            .join(", ");
          console.error(
            `[pstack] doctor: ${foreign.length} skill id(s) resolve to another pstack copy (${sample}${
              foreign.length > 3 ? ", …" : ""
            }); delete that skill root to use this package's text`,
          );
        } catch {
          // A diagnostic must never break the plugin.
        }
      })();
    }, 1500);

    if (process.env.PSTACK_DEBUG) {
      console.error(
        `[pstack] loaded ${skills.length} skills, ${ROLES.length} agents, 2 commands, 2 tools, 1 guard from ${SKILLS_ROOT}`,
      );
      console.error(
        `[pstack] models: ${
          models.present ? `${models.roles.size} role(s) from ${models.path}` : "none, every role inherits"
        }`,
      );
    }

    return async () => {
      for (const registration of registrations.reverse()) {
        await registration.dispose();
      }
    };
  },
});
