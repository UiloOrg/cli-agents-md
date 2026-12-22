# @uilo/cli-rules — 子项目规则

> 共用规则与加载顺序：`docs/agents/AGENTS.md`；独立规则：`docs/agents.project/`。
> 本文件只写差异与强制项，不复制通用规则。

## 差异

- 定位：规则文档构建器 CLI，提供 `uilo-rules` 命令；默认 `build` 按配置生成 `AGENTS.md` / `CLAUDE.md`（来源分组规则索引、本地绝对基准目录与可选 `rules.skills` glob 分组 Skill 索引），显式 `check` 提供规则与组件结构校验；只读取使用侧 `uilo.config.*` 的 `rules` 段（兼容旧 `rules.config.*`）。
- 配置来源：规则域对象由 `@uilo/config/rules` 提供，本包不复制配置正文。
- 命令：`pnpm install`、`pnpm test`、`pnpm lint`

## 强制红线

- CLI 与配置分包：`uilo-rules` 命令只能在本包实现，禁止移回 `@uilo/config`。
- 默认命令是构建（`build`）；`check` / `fix` 不得抢占默认命令。
- 新增构建或校验能力只读取配置与规则文件，不在本包内置项目规则正文。
- `rules.skills` 仅作为可选附加扩展：只按 glob 分组生成 Skill 索引，不复制、不安装、不分发、不执行 Skill；绝对基准目录只写入本地 gitignored 生成物。
- 修改构建或校验行为必须同步本包测试与根仓 `pnpm test:rules`。
