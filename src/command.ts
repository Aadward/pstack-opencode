import type { PromptInput } from "@opencode/schema/prompt-input";

export interface CommandDeps {
  switchAgent(input: { sessionID: string; agent: string }): Promise<void>;
  synthetic(input: { sessionID: string; text: string }): Promise<unknown>;
  prompt(input: {
    sessionID: string;
    text: string;
    delivery: string;
    files?: PromptInput.Prompt["files"];
    agents?: PromptInput.Prompt["agents"];
    skills?: PromptInput.Prompt["skills"];
  }): Promise<unknown>;
}

export interface CommandInput {
  sessionID: string;
  prompt: PromptInput.Prompt;
  delivery: string;
}

const PSTACK_PREFIX = /^\s*\/pstack\b\s*/i;

type Mention = { start: number; end: number; text: string };
type Mentioned = { mention?: Mention };

function remapMentions<T extends Mentioned>(
  items: readonly T[] | undefined,
  map: (start: number, end: number) => { start: number; end: number } | undefined,
): T[] | undefined {
  if (!items) return undefined;
  return items.map((item) => {
    if (!item.mention) return item;
    const mapped = map(item.mention.start, item.mention.end);
    if (!mapped) {
      const { mention: _dropped, ...rest } = item;
      return rest as T;
    }
    return { ...item, mention: { ...item.mention, ...mapped } };
  });
}

/** `/pstack fix the retry loop` -> `fix the retry loop`. */
export function taskText(text: string): string {
  return text.replace(PSTACK_PREFIX, "").trim();
}

export interface SetupPaths {
  skill: string;
  modelsFile: string;
}

/**
 * `/pstack-setup`. The skill is markdown, so the cheapest honest implementation is a
 * command that switches to pstack-mode and points it at the skill and at the one file
 * it may write. No manual config path has to be remembered by the user.
 */
export async function runSetupCommand(
  deps: CommandDeps,
  { sessionID, prompt, delivery }: CommandInput,
  paths: SetupPaths,
): Promise<void> {
  await deps.switchAgent({ sessionID, agent: "pstack-mode" });

  const raw = prompt.text ?? "";
  const note = raw.trim();
  const text = [
    "Run pstack setup now.",
    `Read ${paths.skill} in full and follow it.`,
    `The model file for this machine is ${paths.modelsFile}. Write only that file; do not edit agent files or the OpenCode config.`,
    "Detect the routes this session offers before writing any of them, and never write a route you have not confirmed.",
    note ? `Extra instruction from the user: ${note}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const noteShift = raw.length - raw.trimStart().length;
  const noteStart = note ? text.lastIndexOf(note) : -1;
  const mapMention = (start: number, end: number) => {
    if (!note || noteStart === -1) return undefined;
    if (start < noteShift || end > noteShift + note.length) return undefined;
    const mapped = { start: start - noteShift + noteStart, end: end - noteShift + noteStart };
    if (mapped.start < 0 || mapped.end > text.length) return undefined;
    return mapped;
  };

  await deps.prompt({
    sessionID,
    text,
    delivery,
    files: remapMentions(prompt.files, mapMention),
    agents: remapMentions(prompt.agents, mapMention),
    skills: remapMentions(prompt.skills, mapMention),
  });
}

/**
 * The `/pstack` command. Switching the agent is what makes the entry point real:
 * the session keeps its model, and pstack-mode's instructions join every request.
 */
export async function runPstackCommand(
  deps: CommandDeps,
  { sessionID, prompt, delivery }: CommandInput,
): Promise<void> {
  const raw = prompt.text ?? "";
  const prefix = PSTACK_PREFIX.exec(raw);
  const shift = prefix ? prefix[0].length : raw.length - raw.trimStart().length;
  const text = taskText(raw);
  await deps.switchAgent({ sessionID, agent: "pstack-mode" });

  if (!text) {
    await deps.synthetic({ sessionID, text: "pstack is active. Waiting for a task." });
    return;
  }

  const mapMention = (start: number, end: number) => {
    const mapped = { start: start - shift, end: end - shift };
    if (mapped.start < 0 || mapped.end < mapped.start || mapped.end > text.length) return undefined;
    return mapped;
  };

  await deps.prompt({
    sessionID,
    text,
    delivery,
    files: remapMentions(prompt.files, mapMention),
    agents: remapMentions(prompt.agents, mapMention),
    skills: remapMentions(prompt.skills, mapMention),
  });
}
