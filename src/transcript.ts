/**
 * Reading a session's own history. pstack's `recall`, `reflect`, `eval`,
 * `session-pickup` and `show-me-your-work` all read chat transcripts, which on
 * Cursor meant parsing jsonl files under `~/.cursor/projects/`. Here the history
 * already exists behind `session.context`, so the port is a tool rather than a
 * path: no storage format to guess and no second copy on disk.
 */

export interface TranscriptInput {
  /** Defaults to the calling session. A child's id comes back from pstack_spawn metadata. */
  session_id?: string;
  /** Messages to render, counted from the end. Default 60. */
  last?: number;
  /** Characters per message before truncation. Default 1200. */
  chars?: number;
  /** List reachable sessions instead of rendering one. */
  list?: boolean;
}

export const TRANSCRIPT_SCHEMA = {
  type: "object",
  properties: {
    session_id: {
      type: "string",
      description:
        "Session to read. Defaults to this one. A pstack_spawn result carries its child's id in metadata.sessionID.",
    },
    list: {
      type: "boolean",
      description: "Return the sessions this server knows about instead of a transcript.",
    },
    last: { type: "number", description: "Messages to render from the end. Default 60." },
    chars: { type: "number", description: "Characters per message before truncation. Default 1200." },
  },
  additionalProperties: false,
} as const;

type Part = { type?: string; text?: string } & Record<string, unknown>;
type Message = { type: string; content?: unknown };

function textOf(parts: ReadonlyArray<Part>): string[] {
  const out: string[] = [];
  for (const part of parts) {
    if (part.type === "text" && typeof part.text === "string") {
      out.push(part.text);
      continue;
    }
    const name = part.tool ?? part.name ?? part.type;
    if (typeof name === "string" && /tool|call|use/i.test(part.type ?? "")) {
      out.push(`[${name}] ${JSON.stringify(part.input ?? part.args ?? {})}`);
    }
  }
  return out;
}

export function renderTranscript(
  messages: ReadonlyArray<Message>,
  sessionID: string,
  options: { last?: number; chars?: number } = {},
): string {
  const last = Math.max(1, Math.floor(options.last ?? 60));
  const chars = Math.max(120, Math.floor(options.chars ?? 1200));
  const tail = messages.slice(-last);
  const lines = [
    `# transcript ${sessionID}`,
    `${messages.length} message(s); showing ${tail.length}${messages.length > tail.length ? " from the end" : ""}.`,
    "",
  ];

  for (const message of tail) {
    const parts = Array.isArray(message.content) ? (message.content as Part[]) : [];
    const text = textOf(parts).join("\n").trim();
    if (!text) continue;
    const clipped = text.length > chars ? `${text.slice(0, chars)}… (${text.length - chars} more characters)` : text;
    lines.push(`## ${message.type}`, clipped, "");
  }

  if (lines.length <= 3) lines.push("(no text content)");
  return lines.join("\n");
}

/** Session lists come from the host, so render whatever fields exist rather than assuming a shape. */
export function renderSessions(sessions: ReadonlyArray<Record<string, unknown>>): string {
  if (!sessions.length) return "No sessions.";
  const lines = [`${sessions.length} session(s):`];
  for (const session of sessions) {
    const id = String(session.id ?? session.sessionID ?? "?");
    const title = typeof session.title === "string" ? session.title : "(untitled)";
    const updated = session.updated ?? session.time ?? session.created ?? "";
    const stamp = updated ? ` ${new Date(updated as string).toISOString().slice(0, 16)}` : "";
    lines.push(`- ${id}${stamp} ${title}`);
  }
  return lines.join("\n");
}
