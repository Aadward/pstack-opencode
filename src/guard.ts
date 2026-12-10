/**
 * pstack's autonomy rule as a permission guard: reversible work proceeds, and the four
 * irreversible classes stop for a human. Only `allow` is upgraded to `ask`; an explicit
 * `ask` or `deny` from the user's own rules is never weakened.
 */

export interface GuardRule {
  id: string;
  pattern: RegExp;
  message: string;
}

const RULES: GuardRule[] = [
  {
    id: "force-push",
    pattern: /\bgit\s+push\b[^\n]*(--force(-with-lease)?\b|(^|\s)-f(\s|$))/i,
    message: "force-push to a shared branch",
  },
  {
    id: "deploy",
    pattern:
      /\b(vercel|netlify|flyctl|fly|heroku|railway|wrangler)\s+(deploy|publish|up)\b|\b(kubectl|helm)\s+(apply|delete|upgrade|install)\b|\bterraform\s+(apply|destroy)\b|\bserverless\s+deploy\b/i,
    message: "deploy",
  },
  {
    id: "delete-data",
    pattern:
      /\brm\s+-[a-z]*[rf][a-z]*\s+(\/|~|\$HOME|\*)(?=\s|$)|\b(DROP|TRUNCATE)\s+(TABLE|DATABASE|SCHEMA)\b|\bprisma\s+migrate\s+reset\b|\bgh\s+repo\s+delete\b|\bdropdb\b/i,
    message: "deleted data",
  },
  {
    id: "external-message",
    pattern:
      /\bgh\s+(pr|issue)\s+(comment|review|close|merge)\b|\bgh\s+release\s+create\b|\bnpm\s+publish\b|\bcargo\s+publish\b/i,
    message: "a message to someone outside the run",
  },
];

export interface GuardMatch {
  id: string;
  message: string;
  resource: string;
}

export function assess(action: string, resources: ReadonlyArray<string>): GuardMatch | undefined {
  if (action !== "shell") return undefined;

  for (const resource of resources) {
    for (const rule of RULES) {
      if (rule.pattern.test(resource)) {
        return { id: rule.id, message: rule.message, resource };
      }
    }
  }
  return undefined;
}

export const GUARD_RULE_IDS = RULES.map((rule) => rule.id);
