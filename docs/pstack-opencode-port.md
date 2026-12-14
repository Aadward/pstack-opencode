> 历史文档：这是移植前与移植中的方案记录，其中 `import.mjs`、`overrides/`、逐字导入等做法已被废弃（见 `pstack.json` 的 `sync` 字段）。现行做法以 `README.md` 与 `docs/STATUS.md` 为准。

# pstack → OpenCode 移植评估

**对象：** `cursor/plugins` 的 `pstack`，v0.15.51，commit `d618077`，MIT，作者 Lauren Tan。
**上游清单：** 见 [`docs/research/cursor-pstack-plugin.md`](./research/cursor-pstack-plugin.md)（逐文件、带来源链接）。
**OpenCode 侧依据：** V2 文档的 Skills / Agents / Commands / Plugins / Tools / Permissions / Instructions 各页。

---

## 1. 结论

pstack 不是软件，是一套**纯提示词与角色编排**：60 个 `SKILL.md`（36 个情境技能 + 24 条原则）、22 个 playbook、2 个 subagent 定义、3 组可选脚本、1 个 Cursor 专属自动化包。它**没有** hooks、没有 `commands/*.md`、没有 rules 文件、没有 MCP server、没有运行时。

因此移植不是"重写一个应用"，而是三件事：

1. **原样搬**：60 个 skill 正文（含 playbook 与原则）在四个 harness 上都是同一种 agent-skills 格式，逐字可读。
2. **做绑定**：把 skill 正文里点名的 Cursor 原语（`Task`、`AskQuestion`、todolist、`.mdc`、Custom Modes、`/loop`）映射到 OpenCode 的 `subagent`、`question`、`permissions`、`agents`、`instructions`、会话/定时器。
3. **换掉两处结构差异**：Cursor 在**每次 `Task` 调用**上选模型，OpenCode 在**每个 agent 定义**上选模型；Cursor 的 Custom Mode 能把一个 skill 钉在整轮对话里，OpenCode 没有这个原语。

估算：**功能面 ~90% 可落地**，其中约 75% 原生等价，15% 需要近似（有损），10% 必须裁掉（Cursor 托管设施）。

---

## 2. pstack 的能力面

| 层 | 内容 | 数量 | 是否有运行时依赖 |
|---|---|---|---|
| 路由 | `poteto-mode`：任务 → 22 个 playbook 之一，把步骤复制进 todo，按步骤触发叶子技能 | 1 | 依赖 host 的 todo 工具 |
| Playbook | feature / bug-fix / refactoring / perf-issue / hillclimb / investigation / multi-phase-plan / prototype / shipping / babysit / eval / autonomous-run / autopilot-* / runtime-forensics / trace-forensics / visual-parity / worktree-cleanup / session-pickup / opening-a-pr / pause-safely / authoring-a-skill | 22 | 纯文本 |
| 原则 | `principle-*`：24 条，路由文件内联索引，叶子全文按需读 | 24 | 纯文本 |
| 情境技能 | arena、swarm、interrogate、architect、how、why、recall、reflect、reframe、sharpen、statechart、figure-it-out、no-comments、no-prose、unslop、technical-writing、tdd、teach、ketchup、setup-pstack、create-verification-skill 等 | 35 | 部分依赖 subagent 并行 |
| Subagent 定义 | `poteto-agent`（通用执行者，带 operator 契约）、`comment-sicko`（评论处理） | 2 | Cursor `subagent_type` |
| 模型配置 | `/setup-pstack` 写 `~/.cursor/rules/pstack-models.mdc`（`alwaysApply: true`），9 行角色 → 模型 slug，带 budget 与 `# defaults: 3` 世代标记 | 1 文件 | Cursor rule 注入 |
| 脚本 | `watch-pr`（13 个 TS 文件，`gh`，stack/queued-stack）、`worktree-audit.sh`、`bootstrap.ts`、`log.sh`、statechart 渲染器（TLA+/Lean） | 4 组 | `bun` / `gh` / `git` / `jq` |
| 自动化包 | `benny`：Slack 分诊 + 复现修复，Automations webhook、`[routine]` 唤醒、`SendToUser` | 1 | Cursor Automations 托管 |
| 清单 | 根 `plugin.json`（Agent Plugins 1.0.0）+ `.cursor-plugin/plugin.json`（只声明 `skills`、`agents`） | 2 | 分发用 |

关键事实：**上游一个 hook 都没有，也没有 command 文件**。所谓 `/arena` 只是"可被斜杠调用的 skill"。这意味着 OpenCode 的 plugin hooks 不是"移植必需"，而是"移植后可以额外加固"的增强项。

---

## 3. OpenCode 提供了什么

| 能力 | OpenCode V2 | 位置 |
|---|---|---|
| Skill 发现 | `~/.config/opencode/skills`、`.opencode/skills`、兼容根 `~/.claude/skills`、`~/.agents/skills`；目录式 `SKILL.md` 或扁平 `<name>.md` | `skills` 文档 |
| 隐藏技能 | `disable-model-invocation: true` 或 `metadata.opencode/autoinvoke: false`（仍可按 ID 显式加载） | 同上 |
| 路由 | 技能正文里写相对路径，agent 用 `read` 打开；不依赖 skill 工具 | 同上 |
| Agent | `.opencode/agents/*.md`，`mode: subagent`，`model: provider/model#variant`，`permissions` 规则表，`steps`、`hidden` | `agents` 文档 |
| 子 agent | `subagent` 工具，**总是在后台**，去 idle 时回报；可用 `sessionID` 续跑；**默认嵌套深度 1** | `tools` 文档 |
| 用户交互 | `question` 工具（选项 + 自由输入） | `tools` 文档 |
| 命令 | `.opencode/commands/*.md`，`$ARGUMENTS`/`$1`，`agent`、`model`、`subagent: true`，`!`反引号`` 注入 shell 输出 | `commands` 文档 |
| 权限 | `{ action, resource, effect: allow|ask|deny }`，支持通配、`~` 展开；`skill`、`subagent`、`shell`、`edit`、`read` 等动作 | `agents`/`permissions` |
| 常驻指令 | `AGENTS.md`（全局 + 逐级）+ `instructions` 数组（文件/glob/URL） | `instructions` 文档 |
| 插件 | `.opencode/plugins/`，`Plugin.define({ id, setup })`；hooks：`session.prompt`、`session.context`、`tool.execute.before/after`、`permission.evaluate`、`shell.create.before`；API：`session.create/switchAgent/switchModel/prompt`、`tool.transform`、`skill.transform`、`storage`、`event.subscribe` | `build/plugins/server` |
| Worktree | `worktree_create/list/remove`；插件可注册 worktree 策略 | `tools`/插件文档 |
| 调度 | 核心无调度器；插件可在 `setup` 里 `setInterval`，或用外部 cron 跑 `opencode run` | 插件文档 |
| 分发 | npm 插件包；skill HTTP catalog（`index.json` + `version`）；`plugins` 配置数组 | `skills`/`plugins` 文档 |

---

## 4. 逐项移植矩阵

图例：**原生** = 语义等价；**映射** = 换原语，行为一致；**近似** = 有损，需在 adapter 里写明；**裁掉** = 无对应，按 pstack 的规矩输出一行 `Skipped on OpenCode: …`。

| # | pstack 能力 | OpenCode 落点 | 判定 |
|---|---|---|---|
| 1 | 60 个 `SKILL.md`、22 playbook、24 原则 | 目录树放进 skill 根，正文不改 | **原生** |
| 2 | 斜杠调用（`/arena` 等 36 个） | skill 即 `/name`；59/60 设 `disable-model-invocation` | **原生** |
| 3 | 技能间路由（`../<name>/SKILL.md`） | `read` 打开绝对/相对路径；需保证 `name` == 目录名 | **原生** |
| 4 | `Task` 派生子 agent | `subagent` 工具 + `pstack-<role>` agent id | **映射** |
| 5 | `poteto-agent` / `comment-sicko` | 写进派生 brief（先读 `worker.md`）或额外 agent 定义 | **映射** |
| 6 | `run_in_background: true` | 子 agent 恒为后台，完成即回报 | **原生** |
| 7 | `readonly: true` | agent `permissions`：`edit`/`shell` deny，`read`/`grep`/`glob` allow | **原生** |
| 8 | `environment: "cloud"` / `cloud_base_branch` | `git worktree add` 或 `worktree_create` | **近似**（本机并行，无托管 VM） |
| 9 | `resume` | 用返回的 `sessionID` 继续同一子会话 | **近似**（续跑是并流，不是精确恢复） |
| 10 | `file_attachments` | 插件 `session.prompt` 可带 files；`subagent` 工具输入不支持 | **近似**（在 brief 里给绝对路径） |
| 11 | `AskQuestion` | `question` 工具 | **原生**（现有移植误判为"无"） |
| 12 | todolist 工具 | 无；步骤写在回复里、按阶段整体重写，或写 `workorder.md` | **近似** |
| 13 | 每角色模型（`.mdc` 9 行） | agent 文件 `model:` 或插件读取 `models.json` 后 `switchModel` | **映射** |
| 14 | 每次 `Task` 调用的模型覆盖 | 插件工具：`session.create` → `switchAgent` → `switchModel` → `prompt` | **近似**（能力可达，需自建工具） |
| 15 | Custom Modes（skill 钉在整轮） | 建一个 primary agent，`system` = `poteto-mode` 正文；或 `session.prompt` hook 每轮注入 | **近似**（两种都可，前者最稳） |
| 16 | `/loop` 唤醒 | 插件 `setInterval`；或外部 cron/`while` 跑 `opencode run` | **近似**（无内建） |
| 17 | Cursor Automations + `benny` | 无托管 webhook/Slack；外部调度 + `opencode run` + Slack API 重建 | **裁掉**（可重建，非移植） |
| 18 | `/automate`、`/create-skill`、`/add-plugin` | 自定义 command / 文档步骤；`/add-plugin` 换成 npm 包或 catalog | **映射** |
| 19 | Bugbot | 无对应；PR 评论按普通 review thread 用 `gh` 处理 | **裁掉** |
| 20 | cloud-agent dashboard、Project workers | 无；本地 worktree + 并行会话 | **裁掉** |
| 21 | 会话转录目录 `~/.cursor/projects/<slug>/agent-transcripts/` | OpenCode session API / `opencode run` 日志 | **映射**（结构不同） |
| 22 | `watch-pr`、`worktree-audit.sh`、`bootstrap.ts`、`log.sh` | `shell`（可 `background: true`），依赖 `bun`/`gh`/`git`/`jq` | **原生** |
| 23 | statechart 渲染（TLA+/Lean） | 外部工具链，照跑 | **原生** |
| 24 | 版本/分发（双 manifest） | npm 插件 `package.json`；skill catalog `index.json` + `version` | **映射** |
| 25 | 文档/CI 漂移检查 | 脚本原样；OpenCode 侧加 `verify`（见 §6） | **原生** |
| 26 | 依赖 `cursor-team-kit` 的 `/deslop`、`control-ui`、`control-cli` | 三个技能已原样移植到 `extras/skills/`，随包发布 | **原生** |

### 必须承认的三处结构性损失

1. **每调用模型**：不写插件就只能"一角色一 agent"，同一 agent 内无法按任务难度换模型；写了插件可以恢复（`switchModel`），但 Cursor 的"一次 fan-out 里每臂不同模型"仍更顺手。
2. **嵌套深度 1**：`build`（父）→ `pstack-code`（子）之后，子不能再派子。pstack 的分层派发（路由 → architect → workers）必须压平成"父统一扇出"，或由插件直接建会话绕过工具层。
3. **Custom Mode**：没有"按一次 option+enter 就整轮生效"的轻量原语；替代品要么是常驻 agent，要么是每轮注入，都会改变会话模型选择与提示词预算。

---

## 5. 推荐移植架构

保持"单一技能源 + 每 harness 一个绑定"的形态（这也是现有 `pstack-any` 已经验证过的思路），但把 OpenCode 侧补成三层：

```
pstack-opencode/
├─ upstream/                     # 只读镜像，pin 到 commit
├─ skills/                       # 60 个技能，import 生成，不手改
├─ overrides/                    # 手工覆盖：poteto-mode、setup-pstack
├─ adapters/
│  ├─ harness/SKILL.md           # OpenCode 原语映射表（唯一必读）
│  └─ cursor/SKILL.md            # 保留，供上游对照
├─ agents/                       # 生成的 pstack-* agent 定义
│  └─ pstack-mode.md             # 新增：primary agent，承载 Custom Mode
├─ commands/
│  ├─ pstack.md                  # /pstack <目标>：加载 harness + poteto-mode
│  └─ pstack-setup.md            # /pstack-setup：等价 /setup-pstack
├─ plugin/
│  ├─ index.ts                   # 可选增强层，见下
│  └─ pstack.models.json         # 角色 → 模型表（替代 .mdc）
└─ scripts/
   ├─ import.mjs  install.mjs  verify.mjs
```

### 5.1 第 1 层：技能核心（必须）

- 逐字导入 60 个 skill，仅做三件事：删 Cursor 专有 frontmatter（`icon`、`color`、`paths`）、改写越出技能根的相对链接、保持 `name` == 目录名。
- `pstack-harness` 作为唯一绑定文件，`disable-model-invocation: true`；`poteto-mode` 第一句要求"先读它"。
- 路由用文件路径，不走 skill 工具——这是四个 harness 上唯一都可靠的机制，也让 59 个隐藏技能仍然可达。

### 5.2 第 2 层：原生绑定（必须）

- **5 个角色 agent**：`pstack-code`、`pstack-judge`、`pstack-worker`、`pstack-explore`、`pstack-reviewer`。`explore` 拒绝 `edit`/`shell`；`reviewer` 拒绝 `subagent`；其余全开。
- **1 个常驻 agent** `pstack-mode`（primary）：`system` 由 `poteto-mode/SKILL.md` 正文生成，`hidden: false`。这是 Custom Mode 的等价物——切到它，规则就在每一次请求里。
- **2 个 command**：`/pstack` 负责"读 harness → 读 poteto-mode → 按 playbook 执行"；`/pstack-setup` 负责写模型表。`$ARGUMENTS` 直接当目标。
- **模型表**：OpenCode 没有 always-apply rule，所以 `setup-pstack` 应写 `pstack.models.json`（或直接改 5 个 agent 的 `model:`）。二选一，别同时写，否则两处漂移。

### 5.3 第 3 层：薄插件（可选，但推荐）

只做原生层做不到的四件事，总计约 200 行：

| 能力 | 钩子/API | 作用 |
|---|---|---|
| 每调用模型 | 自定义工具 `pstack_spawn({ role, model, brief })`：`session.create` → `switchAgent` → `switchModel` → `prompt` | 恢复 Cursor 的 `Task(model=…)`，并绕过嵌套深度 1 |
| 模式常驻 | `session.hook("prompt")` 或 agent `system` | 不切 agent 也能让 poteto-mode 每轮生效 |
| 不可逆操作守卫 | `permission.hook("evaluate")` | `git push --force`、`rm -rf`、`gh pr merge`、deploy 强制 `ask`/`deny`，把 pstack 的 Autonomy 段从文字变成规则 |
| 夜间循环 | `setInterval` 或外部 cron | 近似 `/loop` 与 `autopilot-*` |

插件不要试图复刻 pstack 的提示词——它只提供原语，提示词仍归 skill 树。

### 5.4 分发

- 首选 npm 包 `opencode-pstack`：`exports` 里带 server 部分（工具 + hooks），skill 树随包发布，`plugins` 一行安装。
- 或者 skill HTTP catalog：`index.json` + `version`，`skills` 数组加一行 URL，无需 node 运行时。二者选一即可，不要双轨。

---

## 6. 验证计划（照现有移植的做法，但补三项）

1. **加载**：`opencode api GET /api/skill` 必须列出全部 60 个目录；`opencode debug agents` 必须列出 5+1 个 agent。
2. **解析**：`verify.mjs` 检查 `name` == 目录、kebab-case、description 非空、无 Cursor 专有键、22 个 playbook 与路由列表一一对应。
3. **路由探针**：`opencode run --agent pstack-explore` 给它一个只读"X 怎么工作"的任务，断言它报出 **Investigation** 并引用至少 3 条原则。
4. **追加**：
   - **模型探针**：故意写一个账户没有的 `model:`，确认失败可见（现有移植踩过 placeholder 被当成真路由的坑）。
   - **权限探针**：`pstack-explore` 尝试 `write`，必须被拒绝；`pstack-mode` 下 `git push --force` 必须弹 `ask`。
   - **嵌套探针**：`pstack-code` 再派子 agent，记录是被拒绝（深度 1）还是被插件绕过——这是文档里最容易写错的一条。

---

## 7. 与现有 `pstack-any` 的差距

本机已有 `~/Documents/deepseek-harness/default-workspace/pstack-any`（0.15.51，commit `d618077`），并已安装到 `~/.agents/skills` 与 `~/.config/opencode/agents`。它把第 1、2 层做完了，且实测过 OpenCode 2.4.2。它的缺口正是本文第 3 层：

| 缺口 | 现状 | 影响 |
|---|---|---|
| `AskQuestion` | adapter 写"none" | 过时；OpenCode 有 `question`，应改映射 |
| Custom Mode | 写"不移植" | 可用 `pstack-mode` primary agent 落地，不必放弃 |
| 每调用模型 | 只有 agent 级 `model:` | fan-out 无法按臂换模型 |
| 不可逆操作 | 仅文字规则 | 无 `permission.evaluate` 守卫 |
| `/loop` | 建议外部 cron | 未提供插件内实现 |
| 入口 | 只能手动"读 pstack-harness" | 缺 `/pstack` 与 `/pstack-setup` 命令 |

三条路线：

- **A. 刷新**：只把 upstream 重新 import 到最新 commit，修 adapter 的两处过时结论。成本最低，仍是"skill 层移植"。
- **B. 增补**（推荐）：在 `pstack-any` 上加 `adapters/opencode` 的第 3 层产物——`pstack-mode` agent、两个 command、可选插件、`models.json`，技能树不动。
- **C. 重做**：以 npm 插件为主形态重新打包。收益是安装体验与 per-call 模型；代价是丢掉与 DSH/Claude Code 共用一棵技能树的特性。

---

## 8. 已知坑（来自上游与本机实测）

- **YAML `*`**：`action: *` 是别名，权限文件会静默解析失败；必须加引号。
- **placeholder 模型**：`<provider>/<model>#<variant>` 会被解析成真实路由；宁可省略 `model:`（继承会话模型）。
- **MCP 阻塞**：一个起不来的 MCP server 会让 `opencode run` 无限等待；用项目级 `policies` 的 `mcp.use` deny 隔离。
- **嵌套深度 1**：写在 brief 里的"再派一个 agent"会失败，别把它当承诺。
- **常驻提示词成本**：`pstack-mode` 把路由全文塞进每次请求；长会话要配合 `Guard the Context Window` 原则主动压缩。
- **外部依赖**：`cursor-team-kit` 的 `/deslop`、`control-ui`、`control-cli` 已随包（`extras/skills/`），不再有 skip 分支。
