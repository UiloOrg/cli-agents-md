# @uilo/cli-rules — 子项目规则

> 共用规则与加载顺序：`docs/agents/AGENTS.md`；独立规则：`docs/agents.project/`。
> 本文件只写差异与强制项，不复制通用规则。

## 差异

- 定位：规则与组件结构校验命令行（`uilo-rules check`、`uilo-rules check-sub-components`、`uilo-rules check-i18n`）。
- 命令：`pnpm install`、`pnpm test`、`pnpm lint`

## 强制读取

- `docs/agents/core/架构与仓库.md`
- `docs/agents/core/规则体系.md`
- `docs/agents/core/代码规范.md`
- `docs/agents/testing/测试框架.md`

## 强制红线

- 新增校验项必须同步测试，并保证对现有仓可通过。
- 校验失败必须输出可定位的文件与原因，不能只给汇总。
