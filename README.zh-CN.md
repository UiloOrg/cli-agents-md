# 规则校验工具 @uilo/cli-rules

[English](https://github.com/UiloOrg/cli-rules/blob/main/README.md) | 简体中文

> 自动生成，请修改包内 `content/zh-CN.md` 后运行 `pnpm docs:gen`。

校验规则文件、组件结构、国际化与规则索引，并同步子仓规则。

**何时使用**：提交前或 CI 中检查规范，以及同步规则索引时使用。

- 分类：命令行
- 起始版本：0.2.0
- 仓库：[UiloOrg/cli-rules](https://github.com/UiloOrg/cli-rules)
- 文档：[uiloorg.github.io/cli/zh-CN/cli/cli-rules](https://uiloorg.github.io/cli/zh-CN/cli/cli-rules)

## 安装

```bash
pnpm add @uilo/cli-rules
```

## 命令

### `uilo-rules`

Uilo 规则与组件结构校验 CLI

**用法**：`uilo-rules [command] [options]`

| 选项         | 类型    | 默认值  | 说明               |
| ------------ | ------- | ------- | ------------------ |
| `--root`     | string  | —       | 目标仓库或组件目录 |
| `--lang`     | string  | `en-US` | 输出语言           |
| `--json`     | boolean | —       | 结构化输出         |
| `--no-color` | boolean | —       | 禁用 ANSI 颜色     |
| `--no-local` | boolean | —       | 排除本地规则       |

### `check`

运行当前目标适用的全部检查（只读，默认）

**用法**：`uilo-rules check [options]`

| 选项           | 类型    | 默认值 | 说明                                 |
| -------------- | ------- | ------ | ------------------------------------ |
| `--only`       | string  | —      | 只运行指定 facet（逗号分隔）         |
| `--skip`       | string  | —      | 跳过指定 facet（逗号分隔）           |
| `--categories` | string  | —      | 组件分类目录列表（逗号分隔）         |
| `--strict`     | boolean | —      | 把 warning 提升为失败                |
| `--workspace`  | boolean | —      | 把工作区内的嵌套规则仓纳入检查与修复 |

### `fix`

执行安全修复，例如重新生成 AGENTS.md

**用法**：`uilo-rules fix [options]`

| 选项          | 类型    | 默认值 | 说明                                 |
| ------------- | ------- | ------ | ------------------------------------ |
| `--dry-run`   | boolean | —      | 只展示不写盘                         |
| `--only`      | string  | —      | 只运行指定 facet（逗号分隔）         |
| `--workspace` | boolean | —      | 把工作区内的嵌套规则仓纳入检查与修复 |

CLI 采用静态检查工具通用的 `check` / `fix` 契约：`check` 默认只读并聚合适用检查，`fix` 显式执行安全修复；无子命令等价于 `check`。

## 快速开始

```bash
pnpm add -D @uilo/cli-rules @uilo/config

# 生成或刷新当前仓库的 AGENTS.md 索引（显式写入；monorepo 加 --workspace）
pnpm exec uilo-rules fix --only agents

# 只读校验；省略 command 时等价于 check
pnpm exec uilo-rules check
```

## 最小可运行项目

规则扫描依赖 `docs/agents` 目录与 frontmatter，建议的最小布局：

```text
project/
├── package.json
├── uilo.config.ts
├── AGENTS.project.md
├── AGENTS.md                    # 由 uilo-rules fix 生成
└── docs/agents/
    ├── AGENTS.md
    └── core/规则体系.md
```

```ts
// uilo.config.ts
import { defineUiloConfig } from '@uilo/config/docs';
import { defineRulesConfig } from '@uilo/config/rules';

export default defineUiloConfig({
  rules: defineRulesConfig({
    always: ['core/规则体系'],
    resident: [],
  }),
});
```

```md
---
name: core-rules
description: 在任何操作前读取的规则体系说明。
metadata:
  id: core/规则体系
  title: 规则体系
  category: core
  scope: public
---

# 规则体系

正文内容。
```

`AGENTS.project.md` 写项目差异；`AGENTS.local.md`、`docs/agents.local/` 为本机内容（默认参与生成，可用 `--no-local` 排除）。`AGENTS.md` 为生成物，勿手改。

## 规则配置

在仓库根按 `uilo.config.ts` > `uilo.config.mjs` > `uilo.config.js` > `uilo.config.json` 顺序读取第一个存在的文件的 `rules` 段，不向父目录搜索；都缺失时视为空配置。旧 `rules.config.*` 仅保留迁移期兜底读取并给出弃用告警，不要再新建：

| 字段       | 说明                                                                               |
| ---------- | ---------------------------------------------------------------------------------- |
| `always`   | 始终加载的规则项；生成“必读门禁”，仅在门禁列出，不再进入按需索引                   |
| `resident` | 常驻规则项；正文内联进 `AGENTS.md`；与 `always` 重叠会被 `check --only rules` 拦截 |
| `error`    | 读取结果中的加载错误；成功为 `null`                                                |

`AGENTS.md` 正文（不含按需索引）上限为 16384 字节；超限时 `check --only rules` 会按 `resident` 规则提示体积明细。

## 命令与常用选项

```bash
uilo-rules                 # 等价于 check
uilo-rules check [options] # 只读：运行当前目标适用的全部检查
uilo-rules fix [options]   # 显式：执行安全修复，可 --dry-run
```

### 检查 facet

`check` / `fix` 用 `--only <list>` / `--skip <list>` 选择检查域；未指定时按目标自动启用适用 facet。

| facet            | 检查内容                                                                                                                            | `fix` 可修复          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------- |
| `rules`          | frontmatter、配置重叠、重复 id/name、AGENTS.md 体积；链接、主题目录、submodule 挂载、明文令牌、project 头部                         | 否                    |
| `agents`         | 根 `AGENTS.md` 与规则源一致性；加 `--workspace` 时纳入嵌套规则仓的 `AGENTS.md` 同步、规则脚本 / 依赖 / submodule / project 模板检查 | 是（生成 / 同步索引） |
| `components`     | 组件目录 `AGENTS.md`、`tests/`、中文示例配套的 `.en-US.vue`                                                                         | 否                    |
| `i18n`           | 组件 i18n 语言包与示例文案                                                                                                          | 否                    |
| `sub-components` | 复合组件 `subComponents` 规范、实现、测试与文档                                                                                     | 否                    |

### 全局选项与命令选项

- 全局选项：`--root <dir>` 目标仓库或组件目录（默认当前目录）；`--lang <locale>` 人类输出语言（默认 `en-US`）；`--json` 输出单个 JSON 文档；`--no-color` 禁用 ANSI 颜色；`--no-local` 排除本地规则；`-h, --help`；`-V, --version`。全局选项可位于命令前后。
- `check`：`--only <facets>`、`--skip <facets>`、`--categories <list>`（组件分类列表）、`--strict`（把 warning 提升为失败）、`--workspace`（把嵌套规则仓纳入 `agents` 检查）。`--only` 与 `--skip` 同时包含同一 facet 时返回退出码 `2`。
- `fix`：`--dry-run` 只展示将执行的操作而不写盘；`--only <facets>` 限定 facet；`--workspace` 同步嵌套规则仓。目前只有 `agents` facet 提供自动修复，操作幂等，修复后重新检查并报告剩余问题。
- `--root` 统一仓库与组件目录，目标 `package.json` 含 `uilo.name` 时自动按组件模式处理；不再使用 `--component`。
- 兼容隐藏选项：`--components` 等价于 `--categories`；`--state <dir>` 指定缓存目录；`--file <file>` 指定索引文件；`fix --lenient` 将非根子仓失败降为 warning。它们不进入主帮助。

### 旧命令迁移

旧命令保留为隐藏兼容适配器并输出弃用提示；短别名（`c` / `v` / `i` / `a` / `cr` / `cs` / `ci`）及冲突短选项已移除。正式命令请统一使用 `check` / `fix`：

| 旧命令                                            | 新命令                                              |
| ------------------------------------------------- | --------------------------------------------------- |
| `uilo-rules` / `uilo-rules check`                 | `uilo-rules check`                                  |
| `uilo-rules validate` / `check-rules`             | `uilo-rules check --only rules`                     |
| `uilo-rules index` / `index --check`              | `uilo-rules check --only agents`                    |
| `uilo-rules index --write`                        | `uilo-rules fix --only agents`                      |
| `uilo-rules agents` / `agents --check`            | `uilo-rules check --only agents --workspace`        |
| `uilo-rules agents --write`                       | `uilo-rules fix --only agents --workspace`          |
| `uilo-rules check-i18n [--component d]`           | `uilo-rules check --only i18n [--root d]`           |
| `uilo-rules check-sub-components [--component d]` | `uilo-rules check --only sub-components [--root d]` |

### 输出与退出码

- 人类模式：诊断与修复动作输出到 stderr，成功摘要输出到 stdout；`--lang` 控制本地化文案。
- `--json`：stdout 只输出单个 JSON 文档（`schemaVersion: 1`、`command`、`ok`、`facets`、`summary`、`diagnostics`，`fix` 另含 `fixes` 与可选 `dryRun`）；日志、警告、弃用提示写 stderr，不污染 stdout。
- 退出码：`0` 成功（或修复后无剩余问题）；`1` 校验失败 / 仍有未解决问题；`2` 用法错误、参数冲突、配置无法读取或内部异常。

## 校验内容

- **规则 frontmatter**：仅允许顶层字段 `name`、`description`、`license`、`compatibility`、`metadata`；`name` 必填且为小写 kebab-case（≤64 字）；`description` 必填（≤1024 字）。
- **规则集合**：`docs/agents` 为公共规则，`docs/agents.project` 为项目规则，`docs/agents.local` 为本地规则；重复 `id` / `name`、缺失 frontmatter 都会报错，本地缺失 frontmatter 会跳过。
- **索引生成**：`AGENTS.md` 由 `AGENTS.project.md`、必读门禁（`always`）、常驻正文（`resident`）、`AGENTS.local.md` 与按需索引按顺序拼装；`fix --only agents` 原子写入，幂等且 `--dry-run` 不落盘。
- **只读边界**：`check` 不修改 `AGENTS.md` 或其他受版本控制的生成物；缺失或不一致的 `AGENTS.md` 按错误处理，不再静默通过。
- **`rules` facet**：覆盖规则文件校验与规则仓结构检查（主题目录、链接、submodule 挂载、project 头部、明文令牌）。
- **`agents` facet**：默认覆盖当前仓 `AGENTS.md` 一致性；加 `--workspace` 时同时覆盖嵌套子仓索引 / 规则脚本 / 依赖 / project 模板检查。
- **`components` / `i18n` / `sub-components` facet**：组件目录结构与示例、i18n 语言包与示例文案、复合组件 `subComponents` 实现与文档；组件目标自动启用，普通仓库按需运行或通过 `--only` 显式选择。

## 编程 API

包根（`@uilo/cli-rules`）导出带类型声明的高层 API；CLI 子命令实现不公开：

```ts
import {
  agentsBodyBytes,
  collectRules,
  composeAgents,
  isRulesRepo,
  parseFrontmatter,
  readRulesConfig,
  RULE_THEME_NAMES,
  validateRules,
  writeAgentsIndex,
} from '@uilo/cli-rules';

const { rules } = collectRules(process.cwd(), { useCache: false });
const config = readRulesConfig(process.cwd());
const { errors } = validateRules(process.cwd());
const markdown = composeAgents(process.cwd(), rules, config);
writeAgentsIndex(process.cwd(), rules, config);
```

- `parseFrontmatter(text)`：解析 `---` frontmatter，返回 `{ meta, body, hash }` 或 `null`。
- `isRulesRepo(root)`：判断是否为规则源仓库（`package.json` name 为 `agent-rules`）。
- `collectRules(root, options?)`：扫描 public / project / local 三层规则，返回 `{ rules, missing, stats }`；`options` 支持 `stateDir`、`includeLocal`、`useCache`。
- `readRulesConfig(root)`：读取并规范化 `uilo.config.*` 的 `rules` 段（兼容兜底旧 `rules.config.*`），返回 `{ always, resident, error }`。
- `validateRules(root, options?)`：返回 `{ errors, rules }`，不修改文件。
- `composeAgents(root, rules, config, options?)`：返回 AGENTS.md 全文；`withIndex: false` 时不计按需索引。
- `agentsBodyBytes(root, rules, config)`：返回不含按需索引时的 UTF-8 字节数。
- `writeAgentsIndex(root, rules, config, file?)`：原子写入索引并返回绝对路径。
- `RULE_THEME_NAMES`：内置规则主题目录名常量。

完整函数签名、字段说明见文末 API 参考。

## CI 与发布检查

```bash
# CI 只读校验：单进程聚合全部适用检查
pnpm exec uilo-rules check

# 只校验指定 facet，并输出机器可读 JSON
pnpm exec uilo-rules check --only rules,agents --json

# monorepo 同时校验/修复嵌套规则仓
pnpm exec uilo-rules check --only agents --workspace --json
pnpm exec uilo-rules fix --only agents --workspace

# 本地修复生成物（不要在 CI 中执行写操作）
pnpm exec uilo-rules fix --only agents
```

- 子仓独立安装后可通过 `uilo-rules check` 校验 `uilo.config.*` 的 `rules` 段、AGENTS.md 与组件结构；根仓 `pnpm test:rules` 会覆盖本包测试与规则链路。
- 修改校验行为需同步补充本包测试与根仓规则测试。

## 约定

- 规则正文遵循 Agent Skills 规范，扩展字段只能放入 `metadata`。
- 生成的 `AGENTS.md` 不提交本机绝对路径；本地规则与 `AGENTS.local.md` 不参与公共索引。
- 跳过规则模板目录 `templates/`、`node_modules`、`.git`、构建产物与覆盖率目录。

## API

### 函数

#### `parseFrontmatter`

```ts
parseFrontmatter(text: string): ParsedFrontmatter | null
```

解析 `---` frontmatter；缺失时返回 null。

| 参数   | 类型     | 默认值 | 说明       |
| ------ | -------- | ------ | ---------- |
| `text` | `string` | —      | 文件全文。 |

**返回值**：`ParsedFrontmatter | null` — 解析结果或 null。

#### `isRulesRepo`

```ts
isRulesRepo(root: string): boolean
```

判断目录是否为规则源仓库（`package.json` name 为 agent-rules）。

| 参数   | 类型     | 默认值 | 说明         |
| ------ | -------- | ------ | ------------ |
| `root` | `string` | —      | 仓库根目录。 |

**返回值**：`boolean` — 是否为规则源仓库。

#### `collectRules`

```ts
collectRules(root: string, options?: CollectRulesOptions): CollectRulesResult
```

扫描 public / project / local 三层规则并读取 frontmatter。

| 参数       | 类型                  | 默认值 | 说明         |
| ---------- | --------------------- | ------ | ------------ |
| `root`     | `string`              | —      | 仓库根目录。 |
| `options?` | `CollectRulesOptions` | —      | 收集选项。   |

**返回值**：`CollectRulesResult` — 规则、缺失文件与统计。

#### `readRulesConfig`

```ts
readRulesConfig(root: string): RulesConfigResult
```

按 `uilo.config.ts > .mjs > .js > .json` 读取并规范化 `rules` 段，兼容旧 `rules.config.*`。

| 参数   | 类型     | 默认值 | 说明         |
| ------ | -------- | ------ | ------------ |
| `root` | `string` | —      | 仓库根目录。 |

**返回值**：`RulesConfigResult` — 规范化配置与加载错误。

#### `validateRules`

```ts
validateRules(root: string, options?: ValidateRulesOptions): ValidateRulesResult
```

校验 frontmatter 规范、重复 id/name、规则配置与 AGENTS.md 体积上限。

| 参数       | 类型                   | 默认值 | 说明         |
| ---------- | ---------------------- | ------ | ------------ |
| `root`     | `string`               | —      | 仓库根目录。 |
| `options?` | `ValidateRulesOptions` | —      | 校验选项。   |

**返回值**：`ValidateRulesResult` — 错误列表与规则。

#### `composeAgents`

```ts
composeAgents(root: string, rules: RuleEntry[], config: RulesConfigResult, options?: ComposeAgentsOptions): string
```

生成 AGENTS.md 全文（必读门禁、项目规则、常驻正文、本地规则与按需索引）。

| 参数       | 类型                   | 默认值 | 说明         |
| ---------- | ---------------------- | ------ | ------------ |
| `root`     | `string`               | —      | 仓库根目录。 |
| `rules`    | `RuleEntry[]`          | —      | 已收集规则。 |
| `config`   | `RulesConfigResult`    | —      | 规范化配置。 |
| `options?` | `ComposeAgentsOptions` | —      | 生成选项。   |

**返回值**：`string` — Markdown 全文。

#### `agentsBodyBytes`

```ts
agentsBodyBytes(root: string, rules: RuleEntry[], config: RulesConfigResult): number
```

计算 AGENTS.md 不含按需索引时的字节数。

| 参数     | 类型                | 默认值 | 说明         |
| -------- | ------------------- | ------ | ------------ |
| `root`   | `string`            | —      | 仓库根目录。 |
| `rules`  | `RuleEntry[]`       | —      | 已收集规则。 |
| `config` | `RulesConfigResult` | —      | 规范化配置。 |

**返回值**：`number` — UTF-8 字节数。

#### `writeAgentsIndex`

```ts
writeAgentsIndex(root: string, rules: RuleEntry[], config: RulesConfigResult, file?: string): string
```

原子写入 AGENTS.md 索引文件并返回目标路径。

| 参数     | 类型                | 默认值 | 说明                         |
| -------- | ------------------- | ------ | ---------------------------- |
| `root`   | `string`            | —      | 仓库根目录。                 |
| `rules`  | `RuleEntry[]`       | —      | 已收集规则。                 |
| `config` | `RulesConfigResult` | —      | 规范化配置。                 |
| `file?`  | `string`            | —      | 目标文件，默认 `AGENTS.md`。 |

**返回值**：`string` — 目标文件绝对路径。

### 变量

| 变量               | 类型                | 值  | 说明                 |
| ------------------ | ------------------- | --- | -------------------- |
| `RULE_THEME_NAMES` | `readonly string[]` | —   | 内置规则主题目录名。 |

### 类型定义

#### `RuleScope`

规则文件作用域。

```ts
'public' | 'project' | 'local';
```

#### `FrontmatterMeta`

frontmatter 解析出的元数据。

| 字段             | 类型                      | 默认值 | 说明                     |
| ---------------- | ------------------------- | ------ | ------------------------ |
| `name?`          | `string`                  | `—`    | Agent Skills 规范 name。 |
| `description?`   | `string`                  | `—`    | 触发说明。               |
| `license?`       | `string`                  | `—`    | 许可证。                 |
| `compatibility?` | `string`                  | `—`    | 兼容性说明。             |
| `metadata?`      | `Record<string, unknown>` | `—`    | 规则扩展元数据。         |

#### `ParsedFrontmatter`

frontmatter 解析结果。

| 字段   | 类型              | 默认值 | 说明                     |
| ------ | ----------------- | ------ | ------------------------ |
| `meta` | `FrontmatterMeta` | `—`    | 解析出的元数据。         |
| `body` | `string`          | `—`    | frontmatter 之后的正文。 |
| `hash` | `string`          | `—`    | 原文 SHA-256。           |

#### `RuleEntry`

规则条目摘要。

| 字段           | 类型        | 默认值 | 说明                                  |
| -------------- | ----------- | ------ | ------------------------------------- |
| `id`           | `string`    | `—`    | 规则 ID（相对规则目录、去掉 `.md`）。 |
| `name?`        | `string`    | `—`    | Agent Skills name。                   |
| `description?` | `string`    | `—`    | 规则用途说明。                        |
| `title`        | `string`    | `—`    | 文件标题。                            |
| `scope`        | `RuleScope` | `—`    | 规则作用域。                          |
| `path`         | `string`    | `—`    | 相对仓库根目录的路径。                |

#### `CollectRulesOptions`

收集规则选项。

| 字段            | 类型      | 默认值 | 说明                                               |
| --------------- | --------- | ------ | -------------------------------------------------- |
| `stateDir?`     | `string`  | `—`    | 索引缓存目录，默认 `.kilo/state`。                 |
| `includeLocal?` | `boolean` | `—`    | 是否包含 `docs/agents.local` 本地规则，默认 true。 |
| `useCache?`     | `boolean` | `—`    | 是否读写索缓存，默认 true。                        |

#### `CollectRulesResult`

收集规则结果。

| 字段      | 类型                                                                                                                                                                    | 默认值 | 说明                      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------- |
| `rules`   | `RuleEntry[]`                                                                                                                                                           | `—`    | 已解析规则。              |
| `missing` | `string[]`                                                                                                                                                              | `—`    | 缺少 frontmatter 的文件。 |
| `stats`   | `{     /** 本次新解析文件数。 @en Files parsed in this run. */     parsedFiles: number;     /** 扫描文件总数。 @en Total files scanned. */     totalFiles: number;   }` | `—`    | 本次解析统计。            |

#### `RulesConfigResult`

`uilo.config.*` 的 `rules` 段读取结果（兼容旧 `rules.config.*`）。

| 字段       | 类型             | 默认值 | 说明                        |
| ---------- | ---------------- | ------ | --------------------------- |
| `always`   | `string[]`       | `—`    | always 规则 ID。            |
| `resident` | `string[]`       | `—`    | resident 规则 ID。          |
| `error`    | `string \| null` | `—`    | 配置加载错误；成功为 null。 |

#### `ValidateRulesOptions`

校验规则选项。

| 字段            | 类型      | 默认值 | 说明                               |
| --------------- | --------- | ------ | ---------------------------------- |
| `stateDir?`     | `string`  | `—`    | 索引缓存目录，默认 `.kilo/state`。 |
| `includeLocal?` | `boolean` | `—`    | 是否包含本地规则，默认 true。      |

#### `ValidateRulesResult`

校验规则结果。

| 字段     | 类型          | 默认值 | 说明           |
| -------- | ------------- | ------ | -------------- |
| `errors` | `string[]`    | `—`    | 校验错误列表。 |
| `rules`  | `RuleEntry[]` | `—`    | 已收集规则。   |

#### `ComposeAgentsOptions`

生成 AGENTS.md 选项。

| 字段         | 类型      | 默认值 | 说明                              |
| ------------ | --------- | ------ | --------------------------------- |
| `withIndex?` | `boolean` | `—`    | 是否包含按需规则索引，默认 true。 |
