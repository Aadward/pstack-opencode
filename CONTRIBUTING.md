# 贡献指南

## 工作单元

所有改动从一个 issue 开始。issue 是工作单元，PR 是交付单元。

- Epic issue：一块长期需求，不直接开工。
- Slice issue：一个切片的目标、验收表和明确不做。
- Task issue：一个 PR 的规模，通常 2 到 6 小时。
- Bug issue：先写复现步骤和证据。

没有关联 issue 的 PR 会被 `pr-guard` 拒绝。带 `trivial` 标签的 PR 例外。

## 分支

从最新 `main` 开短分支，命名 `<type>/<issue>-<slug>`：

```text
feat/12-category-crud
fix/31-operator-null
chore/40-hooks
docs/41-readme
test/42-acceptance
```

用 `gh issue develop` 建立 issue 与分支的关联：

```bash
gh issue develop 12 --name feat/12-category-crud --base main --checkout
```

一个 issue 一个分支，一个 PR。分支存活 1 到 3 天，合并后删除。

## 提交

- 一个提交只做一件事。
- 标题用 `<type>(<scope>): <summary>`。
- 正文写原因和验证命令。
- 不直接提交到 `main`。

## PR

- 标题 `<type>(<scope>): <summary> (#<issue>)`。
- 正文必须包含 `Closes #<issue>`。
- 写清运行的验收命令和证据路径。
- 标出本 PR 明确不做的事。
- 用 squash merge，合并后删除分支。

## 完成定义

1. 本 issue 或本切片的验收行都有命令或测试名。
2. 静态检查通过。
3. 运行时验收在干净数据库上通过，或 CI 通过。
4. 证据在 `build/acceptance/<slice>/` 或 CI artifact，并贴回 issue。
5. 没有为了变绿放宽断言，也没有 mock 自己的 API、数据库或鉴权链路。

## 本地设置

```bash
git config core.hooksPath .githooks
```

pre-push 拒绝直接推 `main`，然后跑快速检查。`git push --no-verify` 可以绕过本地检查，CI 仍会验证。

## 文档放哪

| 内容 | 位置 |
|---|---|
| 需求、计划、状态、开放问题 | GitHub Issues 和 milestones |
| 架构决策 | `docs/adr/` |
| 测试策略、验收规则 | `docs/engineering/` |
| 运行说明 | `README.md` |
| 文档导航 | 置顶的 Index issue |
