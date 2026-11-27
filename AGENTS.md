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

<!-- RULES-INDEX:BEGIN -->

## 规则索引（必读，常驻）

- 新会话：先 `node src/cli.mjs validate`，再 `node src/cli.mjs index --check`；索引不一致时 `node src/cli.mjs index --write`，再按本区块读取。
- 路径：`docs/agents/<id>.md`（id 即相对路径）；结束前 `node src/cli.mjs ensure`。
- 独立克隆：`git clone --recurse-submodules`；规则以本仓 `docs/agents/` 为准。

### 始终必读

- core/代码规范 — 在写代码、配置 lint 或提交前检查时使用。
- core/架构与仓库 — 在改包结构、子仓边界或规则挂载方式时使用。
- core/规则体系 — 在新会话开始、规则冲突或修改规则时使用。

### 按改动面必读（命中后再读）

- core/函数拆分规范 — 在拆分函数/组件或评审实现结构时使用。
- core/版本与兼容 — 在改 API 版本、弃用或兼容策略时使用。
- release/发布与更新 — 在改发布、更新、补丁、回滚或清单时使用。
- release/运维与发布 — 在改部署、CI、监控、备份或流量预算时使用。
- testing/发布前必测 — 在发布前或改发布门禁场景时使用。
- testing/测试框架 — 在新增测试、选框架或配置测试环境时使用。
- testing/测试环境与纪律 — 在运行测试、E2E 或处理测试现场时使用。

<!-- RULES-INDEX:END -->
