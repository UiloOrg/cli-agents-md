# @uilo/cli-agents-md — 子项目规则

> 共用规则与加载顺序：`docs/agents/AGENTS.md`；独立规则：`docs/agents.project/`。
> 本文件只写差异与强制项，不复制通用规则。

## 差异

- 定位：AGENTS.md Builder CLI，提供 `uilo-agents-md` 命令；默认 `build` 按配置的 `rules.sources` 生成 `AGENTS.md` / `CLAUDE.md`（inline 正文、必读门禁、按组按需索引与绝对基准目录），显式 `check` 提供规则与组件结构校验；只读取使用侧 `uilo.config.*` 的 `rules` 段。
- 配置来源：规则域对象由 `@uilo/config/rules` 提供，本包不复制配置正文。
- 命令：`pnpm install`、`pnpm test`、`pnpm lint`

## 强制红线

- CLI 与配置分包：`uilo-agents-md` 命令只能在本包实现，禁止移回 `@uilo/config`。
- 默认命令是构建（`build`）；`check` 不得抢占默认命令。
- 新增构建或校验能力只读取配置与规则文件，不在本包内置项目规则正文。
- `sources` 为通用文档源：不区分规则 / Skill；只按 glob 扫描、分组与索引，不复制、不安装、不分发、不执行 Skill；绝对路径只写入本地 gitignored 生成物。
- 不做 `rules.resident` / `rules.skills` 与旧 always 短 ID 的兼容；修改构建或校验行为必须同步本包测试与根仓 `pnpm test:rules`。
