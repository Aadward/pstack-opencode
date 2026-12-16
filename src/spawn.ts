import path from "node:path";

export interface SpawnInput {
  role: "code" | "judge" | "worker" | "explore" | "reviewer" | "comment";
  brief: string;
  model?: string;
  directory?: string;
  background?: boolean;
  description?: string;
}

const ROLE_IDS = ["code", "judge", "worker", "explore", "reviewer", "comment"] as const;

export const SPAWN_SCHEMA = {
  type: "object",
  properties: {
    role: {
      type: "string",
      enum: [...ROLE_IDS],
      description:
        "Role to run. code = features/refactors/fixes; judge = design and prose judgment; worker = swarm slice and verification; explore = read-only tracing; reviewer = arena/interrogate panel seat; comment = the no-comments deletion pass.",
    },
    brief: {
      type: "string",
      description:
        "The task: goal in one sentence, scope (files, data shape, success criteria), and the bar. Do not repeat operator rules.",
    },
    model: {
      type: "string",
      description:
        "Optional provider/model#variant override. Omit to inherit the parent session model, which is the default.",
    },
    directory: {
      type: "string",
      description: "Optional working directory, for example a git worktree. Defaults to this project.",
    },
    background: {
      type: "boolean",
      description:
        "true returns immediately with the child session id. false (default) waits for the child to finish and returns its report.",
    },
    description: {
      type: "string",
      description: "Short session title, shown in session lists.",
    },
  },
  required: ["role", "brief"],
  additionalProperties: false,
} as const;

/** `provider/model#variant` -> the `Model.Ref` shape OpenCode takes. */
export function parseModel(
  value: string,
): { providerID: string; id: string; variant?: string } | undefined {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "auto" || trimmed === "inherit-parent") return undefined;

  const [route, variant] = trimmed.split("#", 2);
  const slash = route.indexOf("/");
  if (slash <= 0 || slash === route.length - 1) {
    throw new Error(
      `pstack_spawn: model "${value}" is not provider/model#variant. Use a route \`opencode models\` lists, or omit it to inherit.`,
    );
  }
  return {
    providerID: route.slice(0, slash),
    id: route.slice(slash + 1),
    ...(variant ? { variant } : {}),
  };
}

export function spawnAgentId(role: SpawnInput["role"]): string {
  return `pstack-${role}`;
}

/** The comment persona runs from any project directory, so the why skill arrives as an absolute path. */
export function commentInstructions(root: string, prompt: string): string {
  const why = path.join(root, "why", "SKILL.md");
  return [
    prompt.trim(),
    "",
    `The \`why\` skill's \`SKILL.md\` is at ${why}. Read that absolute path when judging a claimed keep; do not resolve a relative skills path from the working directory.`,
  ].join("\n");
}

export function briefWithContract(
  root: string,
  role: SpawnInput["role"],
  brief: string,
): string {
  // The comment pass is a fixed persona, not a poteto-mode worker: no worker contract.
  if (role === "comment") return brief.trim();

  const worker = path.join(root, "poteto-mode", "worker.md");
  const mode = path.join(root, "poteto-mode", "SKILL.md");
  const harness = path.join(root, "pstack-harness", "SKILL.md");
  return [
    `Read ${worker} before anything else.`,
    `The OpenCode binding is at ${harness}; read it once before your first delegated step.`,
    `You are operating as poteto-mode's full agent style. Read the \`poteto-mode\` skill's \`SKILL.md\` in full before doing any work, including its inline Principles index. It is at ${mode}. Use the absolute path your parent gave you. If no such file exists, stop and tell your parent. Navigate to a leaf \`principle-*\` skill whenever you apply that principle.`,
    "",
    brief.trim(),
  ].join("\n");
}

/** Last assistant text in a session, used for the blocking spawn path. */
export function lastAssistantText(
  messages: ReadonlyArray<{ type: string; content?: unknown }>,
): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message.type !== "assistant") continue;
    const content = Array.isArray(message.content) ? message.content : [];
    const text = content
      .filter((part): part is { type: "text"; text: string } => {
        return (
          typeof part === "object" &&
          part !== null &&
          (part as { type?: string }).type === "text" &&
          typeof (part as { text?: unknown }).text === "string"
        );
      })
      .map((part) => part.text)
      .join("\n")
      .trim();
    if (text) return text;
  }
  return "";
}
