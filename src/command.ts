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
  }): Promise<unknown>;
}

export interface CommandInput {
  sessionID: string;
  prompt: PromptInput.Prompt;
  delivery: string;
}

/** `/pstack fix the retry loop` -> `fix the retry loop`. */
export function taskText(text: string): string {
  return text.replace(/^\s*\/pstack\b\s*/i, "").trim();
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

  const note = prompt.text?.trim();
  const text = [
    "Run pstack setup now.",
    `Read ${paths.skill} in full and follow it.`,
    `The model file for this machine is ${paths.modelsFile}. Write only that file; do not edit agent files or the OpenCode config.`,
    "Detect the routes this session offers before writing any of them, and never write a route you have not confirmed.",
    note ? `Extra instruction from the user: ${note}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  await deps.prompt({ sessionID, text, delivery, files: prompt.files, agents: prompt.agents });
}

/**
 * The `/pstack` command. Switching the agent is what makes the entry point real:
 * the session keeps its model, and pstack-mode's instructions join every request.
 */
export async function runPstackCommand(
  deps: CommandDeps,
  { sessionID, prompt, delivery }: CommandInput,
): Promise<void> {
  const text = taskText(prompt.text ?? "");
  await deps.switchAgent({ sessionID, agent: "pstack-mode" });

  if (!text) {
    await deps.synthetic({ sessionID, text: "pstack is active. Waiting for a task." });
    return;
  }

  await deps.prompt({
    sessionID,
    text,
    delivery,
    files: prompt.files,
    agents: prompt.agents,
  });
}
