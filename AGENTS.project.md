# @uilo/cli-rules — 子项目规则

> 共用规则与加载顺序：`docs/agents/AGENTS.md`；独立规则：`docs/agents.project/`。
> 本文件只写差异与强制项，不复制通用规则。

## 差异

- 定位：规则与组件结构校验 CLI，提供 `uilo-rules` 命令；只读取使用侧 `uilo.config.*` 的 `rules` 段（兼容旧 `rules.config.*`）。
- 配置来源：规则域对象由 `@uilo/config/rules` 提供，本包不复制配置正文。
- 命令：`pnpm install`、`pnpm test`、`pnpm lint`

## 强制红线

- CLI 与配置分包：`uilo-rules` 命令只能在本包实现，禁止移回 `@uilo/config`。
- 新增校验子命令只读取配置与规则文件，不在本包内置项目规则正文。
- 修改校验行为必须同步本包测试与根仓 `pnpm test:rules`。
