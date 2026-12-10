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
