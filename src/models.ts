/**
 * Per-role model routes, persisted in one file so `/pstack-setup` has a single place
 * to write and the plugin has a single place to read. Nothing here is required: with
 * no file, every role inherits the session model.
 *
 * The keys are upstream's role names, because that is the table users already know
 * from Cursor's `pstack-models.mdc`. Short keys (`code`, `judge`, …) are accepted too.
 */

import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export const ROLE_KEYS = [
  "feature, refactoring",
  "bug-fix",
  "perf-issue",
  "hillclimb",
  "judgment and prose",
  "arena runners",
  "arena cross-judge pool",
  "swarm workers",
  "interrogate reviewers",
] as const;

export type RoleKey = (typeof ROLE_KEYS)[number];
export type AgentRole = "code" | "judge" | "worker" | "explore" | "reviewer" | "comment";

/** Which single upstream role supplies each agent's default model. */
export const AGENT_ROLE_KEY: Record<AgentRole, RoleKey | undefined> = {
  code: "feature, refactoring",
  judge: "judgment and prose",
  worker: "swarm workers",
  explore: undefined,
  reviewer: "interrogate reviewers",
  comment: undefined,
};

const ALIASES: Record<string, RoleKey> = {
  code: "feature, refactoring",
  feature: "feature, refactoring",
  refactoring: "feature, refactoring",
  "feature and refactoring": "feature, refactoring",
  "bug fix": "bug-fix",
  bugfix: "bug-fix",
  "perf issue": "perf-issue",
  perf: "perf-issue",
  judge: "judgment and prose",
  judgment: "judgment and prose",
  "judgment, prose": "judgment and prose",
  arena: "arena runners",
  "arena runner": "arena runners",
  "cross judge": "arena cross-judge pool",
  "cross-judge": "arena cross-judge pool",
  "cross-judge pool": "arena cross-judge pool",
  swarm: "swarm workers",
  worker: "swarm workers",
  "swarm worker": "swarm workers",
  interrogate: "interrogate reviewers",
  reviewer: "interrogate reviewers",
  "interrogate reviewer": "interrogate reviewers",
};

/** `auto` and `inherit-parent` both mean "run on the parent session model". */
const INHERIT = new Set(["inherit-parent", "auto"]);

export interface Route {
  providerID: string;
  id: string;
  variant?: string;
}

export interface AvailableRoute {
  providerID: string;
  id: string;
  variants?: readonly string[];
}

export interface ModelsConfig {
  path: string;
  present: boolean;
  budget?: string;
  /** Validated entries per role. `inherit-parent` is kept as-is; invalid routes are dropped. */
  roles: Map<RoleKey, string[]>;
  /** Routes that were written but are not available here. Each one is reported at startup. */
  issues: string[];
  warnings: string[];
}

/** Same resolution the installer uses, so the CLI and the plugin never disagree. */
export function modelsPath(): string {
  const explicit = process.env.PSTACK_MODELS_FILE?.trim();
  if (explicit) return path.resolve(explicit);

  const configHome = process.env.XDG_CONFIG_HOME?.trim() || path.join(os.homedir(), ".config");
  return path.join(configHome, "opencode", "pstack.models.json");
}

function normalizeKey(raw: string): RoleKey | undefined {
  const key = raw.trim().toLowerCase().replace(/\s+/g, " ").replace(/^["']|["']$/g, "");
  if (!key) return undefined;
  const direct = ROLE_KEYS.find((candidate) => candidate === key);
  if (direct) return direct;
  return ALIASES[key];
}

function asList(value: unknown): string[] {
  if (typeof value === "string") {
    return value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean);
  }
  if (Array.isArray(value)) return value.filter((part): part is string => typeof part === "string");
  return [];
}

function keyIndex(available: readonly AvailableRoute[]): Map<string, Set<string>> {
  const index = new Map<string, Set<string>>();
  for (const route of available) {
    index.set(`${route.providerID}/${route.id}`, new Set(route.variants ?? []));
  }
  return index;
}

function validate(entries: Map<RoleKey, string[]>, available: readonly AvailableRoute[], issues: string[]) {
  if (available.length === 0) {
    issues.push("no models are available yet, so routes in the file could not be checked");
    return;
  }

  const index = keyIndex(available);
  for (const [role, values] of [...entries]) {
    const kept: string[] = [];
    for (const value of values) {
      const route = value.trim();
      if (!route) continue;
      if (INHERIT.has(route)) {
        kept.push("inherit-parent");
        continue;
      }

      const [base, variant] = route.split("#", 2);
      const variants = index.get(base);
      if (!variants) {
        issues.push(`${role}: "${route}" is not a route this session offers; the role inherits instead`);
        continue;
      }
      if (variant && !variants.has(variant)) {
        issues.push(`${role}: "${route}" has no variant "${variant}"; the role inherits instead`);
        continue;
      }
      kept.push(route);
    }

    if (kept.length) entries.set(role, kept);
    else entries.delete(role);
  }
}

function parse(text: string, warnings: string[]): { budget?: string; entries: Map<RoleKey, string[]> } {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new Error(`not valid JSON: ${(error as Error).message}`);
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) {
    throw new Error("expected an object with a `roles` map");
  }

  const doc = data as Record<string, unknown>;
  const inner = doc.roles ?? doc.models;
  const source =
    typeof inner === "object" && inner !== null && !Array.isArray(inner)
      ? (inner as Record<string, unknown>)
      : doc;

  const entries = new Map<RoleKey, string[]>();
  for (const [rawKey, value] of Object.entries(source)) {
    if (inner === undefined && (rawKey === "budget" || rawKey.startsWith("$"))) continue;
    const key = normalizeKey(rawKey);
    if (!key) {
      if (inner === undefined && (rawKey === "version" || rawKey === "schema")) continue;
      warnings.push(`"${rawKey}" is not a pstack role; ignored`);
      continue;
    }
    const values = asList(value);
    if (!values.length) continue;
    entries.set(key, values);
  }

  return { budget: typeof doc.budget === "string" ? doc.budget : undefined, entries };
}

/** Read and validate the models file. A missing file is normal, not an error. */
export async function loadModels(available: readonly AvailableRoute[]): Promise<ModelsConfig> {
  const file = modelsPath();
  const issues: string[] = [];
  const warnings: string[] = [];
  const config: ModelsConfig = { path: file, present: false, roles: new Map(), issues, warnings };

  if (!existsSync(file)) return config;
  config.present = true;

  const parsed = parse(await readFile(file, "utf8"), warnings);
  config.budget = parsed.budget;
  config.roles = parsed.entries;
  validate(config.roles, available, issues);
  return config;
}

export function parseRoute(value: string): Route | undefined {
  const trimmed = value.trim();
  if (!trimmed || INHERIT.has(trimmed)) return undefined;

  const [base, variant] = trimmed.split("#", 2);
  const slash = base.indexOf("/");
  if (slash <= 0 || slash === base.length - 1) {
    throw new Error(`"${value}" is not provider/model#variant`);
  }
  return {
    providerID: base.slice(0, slash),
    id: base.slice(slash + 1),
    ...(variant ? { variant } : {}),
  };
}

function firstRoute(values: string[] | undefined): Route | undefined {
  for (const value of values ?? []) {
    const route = parseRoute(value);
    if (route) return route;
  }
  return undefined;
}

/** The model an agent is registered with. Undefined means inherit. */
export function agentModel(config: ModelsConfig, role: AgentRole): Route | undefined {
  const key = AGENT_ROLE_KEY[role];
  return key ? firstRoute(config.roles.get(key)) : undefined;
}

/**
 * The model a spawn gets when the caller passes no explicit model. For `code` this is
 * only a default: the router passes the exact playbook role's route when it delegates.
 */
export function spawnModel(config: ModelsConfig, role: AgentRole): Route | undefined {
  return agentModel(config, role);
}

/** A short table the router can copy from, instead of reading the file each turn. */
export function renderModels(config: ModelsConfig): string {
  if (!config.present) {
    return "No model file is installed, so every role inherits the session model. Cursor slugs named in any skill do not exist here: ignore them and inherit.";
  }

  const lines = ROLE_KEYS.map((key) => {
    const values = config.roles.get(key);
    return `- ${key}: ${values?.length ? values.join(", ") : "inherit-parent"}`;
  });

  return [
    `Model routes come from ${config.path}${config.budget ? ` (budget: ${config.budget})` : ""}:`,
    ...lines,
    "`inherit-parent` means omit the model. Pass the matching route as `model` when you delegate.",
    "Cursor slugs such as claude-* and gemini-* do not exist here: ignore any skill's Cursor defaults and use this table.",
  ].join("\n");
}

/**
 * Upstream text names Cursor paths. The package rewrites them at registration so the
 * shipped skill files stay byte-identical to upstream and a re-import loses nothing.
 */
export function adaptContent(text: string, modelsFile: string): string {
  return text
    .replaceAll("~/.cursor/rules/pstack-models.mdc", modelsFile)
    .replaceAll("~/.cursor/skills/", "~/.config/opencode/skills/")
    .replaceAll(".cursor/skills/", ".opencode/skills/")
    .replaceAll("`.cursor/rules/**`", "`AGENTS.md`");
}
