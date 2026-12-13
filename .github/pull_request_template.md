## Why

Closes #

<!-- 为什么做。关联的切片 issue 和验收行。 -->

## What changed

<!-- 改了哪些模块，为什么这样改。 -->

## Acceptance

- [ ] 静态检查通过。
- [ ] 运行时验收在干净数据库上通过，或 CI 的 acceptance job 通过。
- 证据：<!-- CI run、build/acceptance/<slice>/summary.txt、db.txt -->

## Deferred

<!-- 本 PR 明确不做的事。 -->

## Risk

<!-- 回滚方式、影响面、未覆盖的边界。 -->

## Reviewer notes

- [ ] 没有为了变绿放宽断言，也没有 mock 自己的 API、数据库或鉴权链路。
- [ ] 验收断言的改动已经在上面说明原因。
