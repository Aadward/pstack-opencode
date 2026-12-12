import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

export interface PstackSkill {
  id: string;
  name: string;
  description: string;
  /** Real file on disk. The skill loader and every `read`-based route use it. */
  path: string;
  /** Markdown body without frontmatter. */
  content: string;
  /** Only the entry skill is visible to model selection. */
  autoinvoke: boolean;
}

/** Skills the model may discover on its own. Everything else is reached by path or by id. */
const VISIBLE = new Set(["pstack"]);

const FRONTMATTER = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/;
const KEY_LINE = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/;

function unquote(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }
  return trimmed;
}

export function splitFrontmatter(text: string): {
  data: Record<string, string>;
  body: string;
} {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
  const match = FRONTMATTER.exec(normalized);
  if (!match) return { data: {}, body: normalized };

  const data: Record<string, string> = {};
  for (const line of match[1].split("\n")) {
    const kv = KEY_LINE.exec(line);
    if (!kv) continue;
    data[kv[1]] = unquote(kv[2]);
  }
  return { data, body: normalized.slice(match[0].length) };
}

/** Every directory under `root` that holds a SKILL.md is one skill. */
export async function loadSkills(root: string): Promise<PstackSkill[]> {
  const entries = await readdir(root, { withFileTypes: true });
  const skills: PstackSkill[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const file = path.join(root, entry.name, "SKILL.md");
    try {
      const info = await stat(file);
      if (!info.isFile()) continue;
    } catch {
      continue;
    }

    const raw = await readFile(file, "utf8");
    const { data, body } = splitFrontmatter(raw);
    const id = entry.name;
    skills.push({
      id,
      name: data.name || id,
      description: data.description || "",
      path: file,
      content: body,
      autoinvoke: VISIBLE.has(id),
    });
  }

  skills.sort((a, b) => a.id.localeCompare(b.id));
  return skills;
}

/** The entry skill names the tree root at runtime so no absolute path is baked into the package. */
export function entrySkillBody(root: string): string {
  return [
    "# pstack",
    "",
    "pstack is installed and ready. Do not ask the user to configure anything.",
    "",
    `The pstack skill tree is at \`${root}\`.`,
    "",
    `The OpenCode binding is \`${path.join(root, "pstack-harness", "SKILL.md")}\`; read it once before the first delegated step.`,
    "",
    `Read \`${path.join(root, "poteto-mode", "SKILL.md")}\` in full before acting, then follow it,`,
    "including its playbook routing and its delegation contract.",
    "",
    `When you delegate, the first line of the brief is \`Read ${path.join(root, "poteto-mode", "worker.md")} before anything else.\``,
  ].join("\n");
}
