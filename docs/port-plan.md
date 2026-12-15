> 历史文档：这是移植前与移植中的方案记录，其中 `import.mjs`、`overrides/`、逐字导入等做法已被废弃（见 `pstack.json` 的 `sync` 字段）。现行做法以 `README.md` 与 `docs/STATUS.md` 为准。

# pstack → OpenCode 范围清单与实施计划

**路线：** C — 以 npm 插件为主形态重做。
**上游：** pstack `0.15.51`，commit `d618077`，MIT。
**依据：** [`docs/research/cursor-pstack-plugin.md`](./research/cursor-pstack-plugin.md)、[`docs/pstack-opencode-port.md`](./pstack-opencode-port.md)。

判定口径：

- **完整**：语义等价，OpenCode 有对应原语，行为不变或只换名字。
- **部分**：能力可达但有损——要么换成更重的机制，要么只能近似，要么需要自建工具补齐。
- **不能**：Cursor 托管设施或专属交互，OpenCode 无对应；只能裁掉或另建，不算移植。

> 实现进度见 [`docs/STATUS.md`](./STATUS.md)。

---

## 1. 完整迁移（25 项）

| # | 能力 | OpenCode 落点 |
|---|---|---|
| 1 | 36 个情境技能（arena、swarm、interrogate、architect、how、why、recall、reflect、sharpen、statechart、no-comments…） | 原样作为 skill 正文 |
| 2 | 24 条 `principle-*` 原则 | 原样 |
| 3 | 22 个 playbook（含步骤、验收契约、暂停点） | 原样，随 `poteto-mode` 目录发布 |
| 4 | 路由：任务 → playbook | `poteto-mode` 按文件名匹配，正文不改 |
| 5 | 叶子技能按路径加载（`../<name>/SKILL.md`） | `read` 打开真实路径；插件注入绝对 skills root |
| 6 | 59/60 技能隐藏、只保留 `setup-pstack` 可被模型发现 | `disable-model-invocation: true` |
| 7 | 斜杠调用 `/arena`、`/swarm`… | skill 即 `/name` |
| 8 | `Task` 派生子 agent | `subagent` 工具 + `pstack-*` agent |
| 9 | `poteto-agent` 的 operator 契约 | 派生 brief 首行强制读 `worker.md` |
| 10 | `readonly: true` | agent `permissions`：deny `edit`/`shell` |
| 11 | 子 agent 后台运行并回报 | OpenCode 子 agent 恒后台，idle 回报 |
| 12 | `resume`（按 id 继续） | `subagent` 传回 `sessionID` 续跑 |
| 13 | `AskQuestion` | `question` 工具 |
| 14 | `watch-pr`（13 个 TS 文件，`gh`，stack/queued-stack） | `shell`，可 `background: true` |
| 15 | `worktree-audit.sh` | 原样 |
| 16 | `bootstrap.ts`（冻结 `bun install` + SHA-256 键） | 原样 |
| 17 | `log.sh`（TSV 决策日志 + 公式注入防护） | 原样 |
| 18 | statechart 渲染（TLA+/Lean） | 原样，外部工具链 |
| 19 | `create-verification-skill` / `maintain-*` 生成本地验证技能 | 生成到 `.opencode/skills/verify-<app>/` |
| 20 | 10 章文档与 `/poteto-help` 入口 | 随插件包发布，`poteto-help` 指向包内路径 |
| 21 | "不可逆才暂停"的自主性规则 | `permission.hook("evaluate")`：force-push / deploy / 删数据 / 对外消息 → `ask`；其余放行 |
| 22 | 证据纪律（Prove It Works、No comments） | 原文保留；验证探针按同一契约断言 |
| 23 | 上游来源追踪（commit、版本、frontmatter 丢弃记录） | `pstack.json` |
| 24 | 导入 / 安装 / 校验脚本 | `import.mjs`、`install.mjs`、`verify.mjs` |
| 25 | 技能目录分发 | npm 包 `files` 内 `skills/` |

---

## 2. 部分迁移（10 项）

| # | 能力 | 近似方案 | 损失 |
|---|---|---|---|
| 1 | 每次 `Task` 的 `model` 覆盖 | 原生只能 agent 级 `model:`；补 `pstack_spawn({role, model})` 工具，内部 `session.create → switchModel → prompt` | 只有走自建工具才有 per-call；原生 `subagent` 工具仍不能 |
| 2 | Custom Modes（option+enter 把 skill 钉整轮） | `pstack-mode` primary agent，`system` = `poteto-mode` 正文 | 要切换 agent；模型随 agent 走；整份路由常驻，token 成本更高 |
| 3 | `/loop` 唤醒 | 插件 `setInterval`，或外部 cron 跑 `opencode run` | 无内建；跨天运行需外部进程 |
| 4 | `run_in_background: true`（按需前台/后台） | 子 agent 一律后台，需要同步时用 `session.wait` | 不能"前台阻塞拿结果"一步完成 |
| 5 | `environment: "cloud"` + `cloud_base_branch` | `worktree_create` / `git worktree add` | 本机并行，无托管 VM、无云分支语义 |
| 6 | todolist 工具 | 回复内维护清单，按阶段整体重写；或写 `workorder.md` | 无 UI 勾选、无跨轮结构化状态 |
| 7 | `file_attachments` | brief 写绝对路径；需要真附件时由插件 `session.prompt` 带 files | 原生 `subagent` 工具输入不支持附件 |
| 8 | 分层派发（路由 → architect → workers） | 父级压平为一次扇出；或用 `pstack_spawn` 从会话层直接建子会话 | 原生嵌套深度 1；绕过方式待实测 |
| 9 | `/add-plugin` / Cursor marketplace | npm 安装，或 skill HTTP catalog | 无"仓库内一键装"，需要 npm 或 URL |
| 10 | `setup-pstack` 的 always-apply 规则文件 | `pstack.models.json` + agent `model:` 字段 | 两处需保持同步；建议只认一处 |

---

## 3. 不能迁移（6 项）

| # | 能力 | 原因 | 处理 |
|---|---|---|---|
| 1 | Cursor Automations（托管调度、`api2.cursor.sh/automations/webhook/<id>`、`[routine]` 唤醒、`SendToUser` secret） | OpenCode 无托管调度、无 webhook 收件端、无 secret 注入面 | 裁掉；需要时用 cron + `opencode run` + 外部 Slack API 重建 |
| 2 | `benny` 自动化包（Slack 分诊 + 复现修复） | 完全构建在 1 之上 | 裁掉；作为独立集成另建，不算 pstack 移植 |
| 3 | Bugbot（自动 review bot） | OpenCode 无对应服务 | 裁掉；PR 评论按普通 thread 用 `gh` 处理 |
| 4 | Cursor cloud agents / Project workers / 托管 VM 面板 | 无托管执行环境 | 裁掉；worktree 是替代，不是等价 |
| 5 | Custom Modes 的"一键钉住"交互 | 属于 Cursor UI 原语 | 能力已由常驻 agent 近似；交互本身不可迁移 |
| 6 | Cursor transcript 目录格式（`~/.cursor/projects/<slug>/agent-transcripts/`） | 数据格式与路径由 Cursor 拥有 | 不迁移；需要历史时用 OpenCode session API |

**外部依赖（不随包发布）：** `cursor-team-kit` 的 `/deslop`、`control-ui`、`control-cli` 不属于原版 pstack 的 60 个 skill，已从本包移除；需要时由外部单独安装。

---

## 4. 完整性评估

| 维度 | 覆盖 | 说明 |
|---|---|---|
| 提示词资产（skill / playbook / 原则 / 文档） | **100%** | 逐字迁移，只删 Cursor 专有 frontmatter |
| 编排原语（子 agent、只读、后台、提问、路由） | **~90%** | 差在 per-call 模型与嵌套深度，插件可补大部分 |
| 配置（角色模型、预算） | **~85%** | 从 always-apply 规则改为 agent 字段/config，需一次重设计 |
| 分发与版本 | **~80%** | npm 包 + 来源追踪；无 marketplace 一键装 |
| 托管设施（Automations、Bugbot、cloud agents） | **0%** | 明确裁掉 |
| **整体（功能面）** | **~88%** | 裁掉的 6 项都不是日常编码工作流的主路径 |

---

## 5. 实施计划

### P0 基座 — 技能树（约 0.5 天）

- 从上游 pinned commit 导入 60 个 skill；删 `icon`/`color`/`paths`；LF 归一化；保持 `name` == 目录名。
- 两条 override：`poteto-mode`（把"子 agent 类型 + 硬编码 slug"改成读绑定层）、`setup-pstack`（写 `models.json`）。
- `scripts/import.mjs`、`verify.mjs`。
- **验收：** `verify.mjs` 输出 60 个技能、22 个 playbook 一一对应、0 警告。

### P1 原生绑定 — 插件注册（约 1 天）

- `src/index.ts`：`Plugin.define`；`setup(ctx)` 用 transform 注册
  - 60 个 skill（`ctx.skill.transform`，真实 `path` 指向包内 `skills/<id>/SKILL.md`）
  - `pstack-mode` primary agent（`system` 由 `poteto-mode` 正文生成，注入绝对 skills root）
  - 5 个角色 agent：`pstack-code` / `judge` / `worker` / `explore` / `reviewer`
  - 2 个 command：`/pstack`、`/pstack-setup`
- **验收：**
  - `opencode api GET /api/skill` 列出全部 60 个目录
  - `opencode debug agents` 列出 6 个 agent，无 placeholder `model:`
  - 路由探针：`opencode run --agent pstack-explore` 命中 Investigation 并引用 ≥3 条原则

### P2 增强层 — 工具与守卫（约 1–1.5 天）

- `pstack_spawn({ role, model?, brief, worktree? })`：`session.create → switchAgent → switchModel → prompt`；brief 首行强制 `Read <abs>/worker.md`。
- `permission.hook("evaluate")`：不可逆操作强制 `ask`；规则表可配置。
- 可选：`session.hook("prompt")` 注入绑定行；`setInterval` 版 `/loop`。
- **验收：**
  - 模型探针：不存在的路由必须报错，不得静默回退
  - 权限探针：`pstack-explore` 写文件被拒；force-push 弹 `ask`
  - 深度探针：记录 `pstack_spawn` 能否从子会话再派子会话（文档未承诺，实测为准）

### P3 分发（约 0.5 天）

- `npm pack`；在空项目里用 `plugins: ["opencode-pstack"]` 安装验证。
- README 写清：安装、`/pstack`、`/pstack-setup`、模型 pin、裁掉项与 skip 行为。
- 版本对齐：`@opencode/plugin` peer range；`pstack.json` 记录上游 commit。

### P4 回归与文档（约 0.5 天）

- 全量 `verify.mjs` + 三项探针脚本化。
- 更新 README 的"不迁移清单"，避免用户误以为 Automations/Bugbot 可用。
- 记录上游升级流程：`import.mjs --ref main` → 重放 overrides → `verify` → `npm pack`。

**合计约 3.5–4 个工作日。**

---

## 6. 关键设计决定（开工前需确认）

1. **技能注入方式**：插件 `skill.transform` 注册（无需拷贝，路径在 `node_modules`）vs 安装到 `~/.config/opencode/skills`。
   - 推荐 transform：单包自洽、升级即生效；风险是 `read` 的相对路径要以包内绝对路径为准。
2. **模型配置单一真相**：`models.json`（供 `pstack_spawn`）vs 每个 agent 的 `model:` 字段。
   - 推荐 `models.json` 为真相，安装时生成 agent 字段；避免两处漂移。
3. **`pstack-mode` 形态**：primary agent（推荐，稳定）vs `prompt` hook 注入（省一次切换，但每轮成本与可控性更差）。
4. **是否保留 skill 文件形态**：保留（推荐）。`disable-model-invocation` + 路径路由是四个 harness 上唯一都可靠的机制。

---

## 7. 零配置交付（安装即用）

目标：用户做完**一次安装动作**后，`/pstack <目标>` 直接可用。不复制技能、不生成 agent、不写规则文件、不改 `AGENTS.md`、不填模型表。

### 7.1 先划清"安装"与"配置"的边界

- **安装** = 让 OpenCode 的进程加载到这个插件。只做一次。
- **配置** = 选择模型、权限、目录、角色。**默认值必须全部可用**，配置只用于"优化"，不是"启用"。

### 7.2 自注册：插件在 `setup()` 里把一切注入

| 资产 | 注入方式 | 用户是否需要动手 |
|---|---|---|
| 60 个 skill | `ctx.skill.transform`，`path` 指向包内真实 `SKILL.md` | 否 |
| 6 个 agent（`pstack-mode` + 5 角色） | `ctx.agent.transform` | 否 |
| 2 个命令（`/pstack`、`/pstack-setup`） | `ctx.command.transform` | 否 |
| `pstack_spawn` 工具 | `ctx.tool.transform` | 否 |
| 不可逆操作守卫 | `ctx.permission.hook("evaluate")` | 否 |
| 模式常驻 | `pstack-mode` 的 `system`，运行时拼入包内绝对路径 | 否 |

关键点：技能**不落到 `~/.config/opencode/skills`**，agent **不写到 `~/.config/opencode/agents`**。包在哪，资产就在哪；`npm update` 即全部更新。

### 7.3 默认值策略（不配置也必须正确）

| 项 | 默认 | 理由 |
|---|---|---|
| 角色模型 | **全部省略 `model:`**，继承会话模型 | 唯一不会写出"账户不存在的路由"的默认；也是文档定义的合法行为 |
| `pstack-mode` | 不设 `model:`，切 agent 不改会话模型 | 用户当前选什么模型就用什么 |
| 权限守卫 | **开**，只拦 4 类不可逆操作 | 默认值安全，且不打断日常 |
| `pstack_spawn` | `model` 参数可选；缺省继承父会话 | 零配置下 fan-out 仍可用 |
| 多模型面板（arena/interrogate） | 未配置时**同模型多席位串行/并行**，报告中注明"单模型面板" | 不猜测、不自动烧钱 |
| `/loop` | 关（提供命令按需启动） | 后台循环不应是默认行为 |
| worktree | 关（`pstack_spawn({ worktree: true })` 才建） | 不默认改用户工作区 |
| `default_agent` | **不改** | 不劫持用户默认 agent |

### 7.4 安装路径（三选一，推荐第 2 个）

1. **配置一行**：全局 `opencode.jsonc` 的 `plugins: ["opencode-pstack"]`。最简单，但算"手工编辑配置"。
2. **安装器写 loader（推荐）**：`npx opencode-pstack init` 在 `~/.config/opencode/plugins/` 写一个单行文件
   `export { default } from "<解析后的包绝对路径>"`。该目录自动加载，零配置编辑；`npm update` 后仍生效。
3. **随包落到本地插件目录**：把整包复制进 `~/.config/opencode/plugins/opencode-pstack/`。完全自洽，但升级需重跑安装器。

安装器职责：解析包路径 → 写 loader → 自检（skill 数、agent 数、命令数）→ 打印"输入 `/pstack <目标>` 开始"。
卸载器 `uninstall` 删除 loader 即可，不碰用户其他配置。

### 7.5 渐进增强（全部可选）

- `/pstack-setup`：检测可用路由，按角色/预算写 `models.json`。不运行也完全可用。
- `pstack doctor`：校验 60 skill、6 agent、2 command、守卫规则是否加载；报告重复 skill ID 与版本。
- `pstack_spawn({ model })`：单次覆盖模型，无需全局配置。

### 7.6 必须处理的冲突与降级

| 情况 | 处理 |
|---|---|
| 机器上已有 `~/.agents/skills/pstack-any`（同 ID 技能） | 插件注册的 ID 必须**覆盖**或**明确让位**，二者只能选一个；`doctor` 报告重复来源，README 说明 |
| `models.json` 里的路由已失效（换账号/下线模型） | 不得静默回退到"上一次可用模型"；报错并提示继承父模型 |
| Windows 路径含空格或非 ASCII | 注入 brief 的路径加引号；`file://` URL 用 `pathToFileURL` |
| 插件 API 版本不匹配 | `peerDependencies` 限定范围；`setup` 里检查 `ctx.app.version`，不兼容时给出单条可读错误，不抛栈 |
| 同名 agent 已存在（用户自定义） | 用 `pstack-` 前缀；冲突时保留用户定义并在 `doctor` 里报告，不静默覆盖 |
| MCP server 起不来导致 `opencode run` 挂起 | 不属于插件职责；README 给项目级 `mcp.use` deny 的排查片段 |

### 7.7 零配置验收（模拟新机）

在临时 `HOME` 下、不预置任何 skills/agents 目录，只做一次安装，然后断言：

1. `/api/skill` 返回 60 个 pstack 目录；`debug agents` 返回 6 个，且没有一个带非空 `model:`。
2. `/pstack 修一个真实小 bug` 能命中 playbook，并派生出 `pstack-worker`，子会话模型 = 父会话模型。
3. `pstack_spawn({ role: "judge" })` 可调用；`{ model: "<不存在>" }` 必须报错。
4. `git push --force` 触发 `ask`；普通 `git commit` 不触发。
5. 删除 loader 后，60 个 skill 与 6 个 agent 全部消失，不留残留文件。

### 7.8 对工期的影响

| 阶段 | 变化 | 增量 |
|---|---|---|
| P0 | 技能树不变；`install.mjs` 从"复制到 skills 根"改为"写 loader + 自检" | +0.25d |
| P1 | 全部改为 transform 自注册；增加 `pstack-mode` system 运行时拼路径 | +0.25d |
| P2 | 增加 `doctor`、冲突检测、模型失效报错 | +0.25d |
| P3 | 分发测试改为"空 HOME 安装" | 不变 |

合计约 **4–4.5 个工作日**。
