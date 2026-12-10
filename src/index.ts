import path from "node:path";
import { fileURLToPath } from "node:url";
import { Plugin } from "@opencode/plugin";
import { entrySkillBody, loadSkills } from "./skills.ts";
import { assess } from "./guard.ts";
import { runPstackCommand } from "./command.ts";
import {
  SPAWN_SCHEMA,
  briefWithContract,
  lastAssistantText,
  parseModel,
  spawnAgentId,
  type SpawnInput,
} from "./spawn.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SKILLS_ROOT = path.resolve(HERE, "..", "skills");

const ENTRY_ID = "pstack";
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
    permissions: [{ action: "*", resource: "*", effect: "allow" }],
  },
  {
    id: "pstack-judge",
    mode: "subagent",
    description:
      "pstack judgment and prose role: reviews designs, writes reviewer-facing prose, and settles calls that need taste rather than measurement.",
    permissions: [{ action: "*", resource: "*", effect: "allow" }],
  },
  {
    id: "pstack-worker",
    mode: "subagent",
    description:
      "pstack worker role: swarm slice worker and the default verifier. Proves a claim by running it, never by asserting it.",
    permissions: [{ action: "*", resource: "*", effect: "allow" }],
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
    ],
  },
  {
    id: "pstack-reviewer",
    mode: "subagent",
    description:
      "pstack reviewer: one seat on an arena or interrogate panel. Attacks a diff and keeps only findings a run proves.",
    permissions: [
      { action: "*", resource: "*", effect: "allow" },
      { action: "subagent", resource: "*", effect: "deny" },
    ],
  },
] as const;

function modeInstructions(root: string): string {
  const mode = path.join(root, "poteto-mode", "SKILL.md");
  const worker = path.join(root, "poteto-mode", "worker.md");
  return [
    "You are running pstack.",
    `The pstack skill tree is at ${root}.`,
    `Before the first non-trivial action in this session, read ${mode} in full and follow it, including its playbook routing.`,
    `Every delegation brief starts with: Read ${worker} before anything else.`,
    "Proceed on reversible work and present the result. Pause only for a deploy, deleted data, a force-push to a shared branch, or a message to someone outside the run.",
    "Do not ask the user to configure anything. The stack is installed and active.",
  ].join("\n");
}

export default Plugin.define({
  id: "pstack",
  async setup(ctx) {
    assertSupported(ctx.app.version);

    const skills = await loadSkills(SKILLS_ROOT);
    const registrations: Array<{ dispose(): Promise<void> }> = [];

    registrations.push(
      await ctx.skill.transform((editor) => {
        for (const skill of skills) {
          const isEntry = skill.id === ENTRY_ID;
          const patch = {
            name: isEntry ? "pstack" : skill.name || skill.id,
            description: isEntry
              ? "Run pstack: route any non-trivial coding task to a playbook, delegate to role subagents, and verify the result."
              : skill.description,
            path: skill.path,
            content: isEntry ? entrySkillBody(SKILLS_ROOT) : skill.content,
            autoinvoke: skill.autoinvoke,
          };

          if (editor.get(skill.id)) {
            editor.update(skill.id, (current) => Object.assign(current, patch));
          } else {
            editor.add({ id: skill.id, ...patch } as never);
          }
        }
      }),
    );

    registrations.push(
      await ctx.agent.transform((editor) => {
        for (const role of ROLES) {
          editor.update(role.id, (agent) => {
            agent.description = role.description;
            agent.mode = role.mode;
            agent.hidden = false;
            agent.permissions = role.permissions.map((rule) => ({ ...rule }));
            if (role.id === "pstack-mode") {
              agent.instructions = modeInstructions(SKILLS_ROOT);
            }
          });
        }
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
      }),
    );

    registrations.push(
      await ctx.tool.transform((editor) => {
        editor.add({
          name: "pstack_spawn",
          description:
            "Spawn a pstack role subagent with an optional per-call model. Defaults to the parent model and to blocking until the child reports. Use it for any pstack delegation when you want a model different from this agent's, or when you need the child's report inline.",
          input: SPAWN_SCHEMA,
          options: { codemode: false },
          execute: async (raw, context) => {
            const input = raw as SpawnInput;
            const model = input.model ? parseModel(input.model) : undefined;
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
              text: briefWithContract(SKILLS_ROOT, input.brief),
            });

            if (input.background) {
              return {
                content: [
                  `Spawned pstack ${input.role} as session ${child.id} in ${directory}.`,
                  "It runs in the background. Continue working, or call pstack_spawn again with background false to block.",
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

    if (process.env.PSTACK_DEBUG) {
      console.error(
        `[pstack] loaded ${skills.length} skills, ${ROLES.length} agents, 1 command, 1 tool, 1 guard from ${SKILLS_ROOT}`,
      );
    }

    return async () => {
      for (const registration of registrations.reverse()) {
        await registration.dispose();
      }
    };
  },
});
