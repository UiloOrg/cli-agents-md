# 规则文档构建器 @uilo/cli-rules

[English](https://github.com/UiloOrg/cli-rules/blob/main/README.md) | 简体中文

按配置构建 AGENTS.md / CLAUDE.md 规则文档（分组规则索引、可选 skills glob 分组 Skill 索引与本地绝对基准目录），并提供规则与组件结构校验。

**何时使用**：生成规则文档、接入已有 skills 目录、同步子仓索引，或在提交前 / CI 中检查规范时使用。

- 分类：命令行
- 起始版本：0.3.0
- 仓库：[UiloOrg/cli-rules](https://github.com/UiloOrg/cli-rules)
- 文档：[uiloorg.github.io/cli/zh-CN/cli/cli-rules](https://uiloorg.github.io/cli/zh-CN/cli/cli-rules)

## 安装

```bash
pnpm add @uilo/cli-rules
```

## 命令

### `uilo-rules`

Uilo 规则文档构建器与校验 CLI

**用法**：`uilo-rules [command] [options]`

| 选项         | 类型    | 默认值  | 说明               |
| ------------ | ------- | ------- | ------------------ |
| `--root`     | string  | —       | 目标仓库或组件目录 |
| `--lang`     | string  | `en-US` | 输出语言           |
| `--json`     | boolean | —       | 结构化输出         |
| `--no-color` | boolean | —       | 禁用 ANSI 颜色     |
| `--no-local` | boolean | —       | 排除本地规则       |

### `build`

按配置构建规则文档（AGENTS.md / CLAUDE.md，默认）

**用法**：`uilo-rules build [options]`

| 选项          | 类型    | 默认值 | 说明                                 |
| ------------- | ------- | ------ | ------------------------------------ |
| `--dry-run`   | boolean | —      | 只展示不写盘                         |
| `--workspace` | boolean | —      | 把工作区内的嵌套规则仓纳入构建或校验 |

### `check`

只读校验规则文档、规则与组件结构（CI 门禁）

**用法**：`uilo-rules check [options]`

| 选项           | 类型    | 默认值 | 说明                                 |
| -------------- | ------- | ------ | ------------------------------------ |
| `--only`       | string  | —      | 只运行指定 facet（逗号分隔）         |
| `--skip`       | string  | —      | 跳过指定 facet（逗号分隔）           |
| `--categories` | string  | —      | 组件分类目录列表（逗号分隔）         |
| `--strict`     | boolean | —      | 把 warning 提升为失败                |
| `--workspace`  | boolean | —      | 把工作区内的嵌套规则仓纳入构建或校验 |

默认命令为 `build`：`uilo-rules` 无子命令等价于 `uilo-rules build`。`check` 只有显式调用时才执行校验，不会修改生成物。

## 快速开始

```bash
pnpm add -D @uilo/cli-rules @uilo/config

# 按配置构建规则文档（默认命令，可省略 build）
pnpm exec uilo-rules

# monorepo 同时构建嵌套规则仓的规则文档
pnpm exec uilo-rules build --workspace

# 显式只读校验（CI 门禁）
pnpm exec uilo-rules check
```

## 最小可运行项目

规则扫描依赖 `docs/agents` 目录与 frontmatter，建议的最小布局：

```text
project/
├── package.json
├── uilo.config.ts
├── AGENTS.project.md
├── AGENTS.md                    # 由 uilo-rules build 生成（默认输出）
├── CLAUDE.md                    # 可选：配置 outputs 后生成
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
    outputs: ['AGENTS.md', 'CLAUDE.md'],
  }),
});
```

```md
---
name: core-rules
description: 在任何操作前读取的规则体系说明。
---

# 规则体系

正文内容。
```

`AGENTS.project.md` 写项目差异；`AGENTS.local.md`、`docs/agents.local/` 为本机内容（默认参与生成，可用 `--no-local` 排除）。生成的规则文档勿手改。

## 规则配置

在仓库根按 `uilo.config.ts` > `uilo.config.mjs` > `uilo.config.js` > `uilo.config.json` 顺序读取第一个存在的文件的 `rules` 段，不向父目录搜索；都缺失时视为空配置。旧 `rules.config.*` 仅保留迁移期兜底读取并给出弃用告警，不要再新建：

| 字段       | 说明                                                                                                                       |
| ---------- | -------------------------------------------------------------------------------------------------------------------------- |
| `always`   | 始终加载的规则项；生成“必读门禁”，仅在门禁列出，不再进入按需索引                                                           |
| `resident` | 常驻规则项；正文内联进规则文档；与 `always` 重叠会被校验拦截                                                               |
| `outputs`  | 构建输出的规则文档，仅支持 `AGENTS.md` / `CLAUDE.md`；省略默认 `['AGENTS.md']`，非法、空数组或重复会校验失败               |
| `skills`   | 可选附加扩展：Skill glob 分组数组，每项 `{ name, glob, exclude? }` 或 glob 字符串简写；一个 glob 一个组，只生成 Skill 索引 |
| `error`    | 读取结果中的加载/配置错误；成功为 `null`                                                                                   |

规则文档正文（不含规则索引与 Skill 索引）上限为 16384 字节；超限时 `check --only rules` 会按 `resident` 规则提示体积明细。

### 可选附加扩展：`rules.skills` 分组

用于项目已有统一 `skills/` 目录、但各 Agent 原生 Skill 目录不同的场景：不搬迁、不复制、不安装、不分发 Skill，只把 `SKILL.md` 的 `name` / `description` 编入独立 Skill 索引。

```ts
import { defineRulesConfig } from '@uilo/config/rules';

rules: defineRulesConfig({
  always: [],
  resident: [],
  outputs: ['AGENTS.md', 'CLAUDE.md'],
  skills: [
    { name: '项目 Skill', glob: 'skills/*', exclude: ['skills/archive/**'] },
    { name: 'Kit Skill', glob: 'packages/kit/skills/*' },
    'extras/exact-skill',
  ],
});
```

- 每个 glob 独立成组，组名来自 `name`（字符串简写时取 glob）；组名不可重复。
- `glob` / `exclude` 只能是仓库根相对模式，支持 `*`、`**`、`?`、`{a,b}` 等；禁止绝对路径、`~`、`..` 与软链逃逸仓库。
- glob 命中 `SKILL.md` 直接收录；命中目录时只读取该目录根 `SKILL.md`（不递归扫资源目录；深层 Skill 用 `**/SKILL.md` 显式匹配）。非 `SKILL.md` 文件忽略。
- 正向 glob 未匹配任何 `SKILL.md` 时报错；`exclude` 命中文件或其祖先目录时排除；结果按 `name`、路径稳定排序。
- 校验 `SKILL.md` frontmatter：`name` 为小写 kebab-case（≤64 字）、`description` 必填（≤1024 字）；顶层字段仅允许 Skill 规范字段；跨组 `name` 重复报错；元数据变化后 `check --only agents` 报生成物过期。
- 只输出 Skill 索引，不内联正文、不执行/复制资源；Skill 索引不计入 16KB 正文上限。

构建产物中的规则与 Skill 索引片段：

```md
## 规则索引

### 公共规则

> 基准目录：`/abs/project/docs/agents`

- `core/规则体系` — 开始任务前读取

### 项目规则

> 基准目录：`/abs/project/docs/agents.project`

- `项目规则` — 项目特定规则

## Skill 索引（按需）

### 项目 Skill

> 基准目录：`/abs/project/skills`

- `uilo-kit` — 使用 @uilo/kit 开发组件与页面时加载
  - 入口：`uilo-kit/SKILL.md`
```

每组只声明一次绝对基准目录；`规则索引` 按公共 / 项目来源分组，`Skill 索引` 按每个 glob 分组，不同分组不合并。

## 命令与常用选项

```bash
uilo-rules                 # 默认：等价于 build
uilo-rules build [options] # 按配置构建规则文档，支持 --dry-run / --workspace
uilo-rules check [options] # 只读：运行当前目标适用的全部校验
```

### 构建命令（`build`）

- 按 `rules.outputs` 写出全部规则文档（默认只写 `AGENTS.md`）；内容由 `AGENTS.project.md`、必读门禁（`always`）、常驻正文（`resident`）、`AGENTS.local.md`、按来源分组的规则索引与可选 Skill 索引拼装。
- 索引使用本地绝对基准目录：必读门禁基于仓根；规则索引按公共 / 项目来源分组，每组只写一次基准目录；每个 Skill glob 分组独立写一次基准目录；条目不重复写绝对路径。
- 原子写入、幂等；`--dry-run` 只输出计划、不写盘，有待写入文件时退出码为 `1`。
- `--workspace` 同时构建工作区内嵌套规则仓的规则文档；嵌套仓使用各自 `uilo.config.*` 的 `outputs` 与 `skills`，并把各自仓根解析为本地绝对基准目录。
- 构建先预检 `rules.outputs`、`rules.skills` 与 Skill 匹配/元数据；预检失败不写盘。构建不执行组件或 i18n 校验；需要校验请显式运行 `uilo-rules check`。

### 检查命令（`check`）与 facet

`check` 用 `--only <list>` / `--skip <list>` 选择检查域；未指定时按目标自动启用适用 facet。`check` 始终只读。

| facet            | 检查内容                                                                                                                                  | 说明 |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `rules`          | frontmatter、配置重叠、重复 id/name、规则文档体积；链接、主题目录、submodule 挂载、明文令牌、project 头部；Skill glob / 匹配 / 元数据校验 | 只读 |
| `agents`         | 配置的全部规则文档（`AGENTS.md` / `CLAUDE.md`）与规则源 / Skill 元数据一致性；加 `--workspace` 时纳入嵌套规则仓同步与规则仓结构检查       | 只读 |
| `components`     | 组件目录 `AGENTS.md`、`tests/`、中文示例配套的 `.en-US.vue`                                                                               | 只读 |
| `i18n`           | 组件 i18n 语言包与示例文案                                                                                                                | 只读 |
| `sub-components` | 复合组件 `subComponents` 规范、实现、测试与文档                                                                                           | 只读 |

### 全局选项与命令选项

- 全局选项：`--root <dir>` 目标仓库或组件目录（默认当前目录）；`--lang <locale>` 人类输出语言（默认 `en-US`）；`--json` 输出单个 JSON 文档；`--no-color` 禁用 ANSI 颜色；`--no-local` 排除本地规则；`-h, --help`；`-V, --version`。全局选项可位于命令前后。
- `build`：`--dry-run` 只展示将写入 / 更新的规则文档；`--workspace` 纳入嵌套规则仓。
- `check`：`--only <facets>`、`--skip <facets>`、`--categories <list>`（组件分类列表）、`--strict`（把 warning 提升为失败）、`--workspace`（把嵌套规则仓纳入 `agents` 检查）。`--only` 与 `--skip` 同时包含同一 facet 时返回退出码 `2`。
- 隐藏选项：`--components` 等价于 `--categories`；`--state <dir>` 指定缓存目录；`build --lenient` 将非根子仓失败降为 warning，供工作区初始化使用。它们不进入主帮助。

### 旧命令迁移

`fix` 与旧命令保留为隐藏兼容适配器并输出弃用提示；短别名（`c` / `v` / `i` / `a` / `cr` / `cs` / `ci`）及冲突短选项已移除。正式命令请统一使用 `build` / `check`：

| 旧命令                                            | 新命令                                              |
| ------------------------------------------------- | --------------------------------------------------- |
| `uilo-rules`（旧默认 check）                      | `uilo-rules build`（现默认）                        |
| `uilo-rules fix --only agents`                    | `uilo-rules build`                                  |
| `uilo-rules check`                                | `uilo-rules check`                                  |
| `uilo-rules validate` / `check-rules`             | `uilo-rules check --only rules`                     |
| `uilo-rules index` / `index --check`              | `uilo-rules check --only agents`                    |
| `uilo-rules index --write`                        | `uilo-rules build`                                  |
| `uilo-rules agents` / `agents --check`            | `uilo-rules check --only agents --workspace`        |
| `uilo-rules agents --write`                       | `uilo-rules build --workspace`                      |
| `uilo-rules check-i18n [--component d]`           | `uilo-rules check --only i18n [--root d]`           |
| `uilo-rules check-sub-components [--component d]` | `uilo-rules check --only sub-components [--root d]` |

旧 `--file <file>` 不再提供，改用 `uilo.config.*` 的 `rules.outputs` 声明输出文件。

### 输出与退出码

- 人类模式：诊断与构建动作输出到 stderr，成功摘要输出到 stdout；`--lang` 控制本地化文案。
- `--json`：stdout 只输出单个 JSON 文档（`schemaVersion: 1`、`command`、`ok`、`facets`、`summary`、`diagnostics`；`build` 另含 `fixes` 与可选 `dryRun`）。日志、警告、弃用提示写 stderr，不污染 stdout。
- 退出码：`0` 成功（`build` 无变化或全部写入成功；`check` 通过）；`1` `check` 失败 / `build --dry-run` 有待写入文件；`2` 用法错误、参数冲突、配置无法读取或内部异常。

## 规则文档构建内容

- **规则 frontmatter**：仅允许顶层字段 `name`、`description`、`license`、`compatibility`、`metadata`；`name` 必填且为小写 kebab-case（≤64 字）；`description` 必填（≤1024 字）。
- **规则集合**：`docs/agents` 为公共规则，`docs/agents.project` 为项目规则，`docs/agents.local` 为本地规则；重复 `id` / `name`、缺失 frontmatter 在校验时报错，本地缺失 frontmatter 会跳过。
- **规则文档生成**：`build` 按 `rules.outputs` 逐个生成 `AGENTS.md` / `CLAUDE.md`，内容为 `AGENTS.project.md`、必读门禁（`always`）、常驻正文（`resident`）、`AGENTS.local.md`、按来源分组的规则索引与可选 Skill 索引；所有变化文件先写临时文件再原子替换，幂等且 `--dry-run` 不落盘。
- **索引基准目录**：必读门禁写仓根绝对基准目录；规则索引按公共规则 / 项目规则拆分，Skill 索引按每个 glob 分组拆分；每组只出现一次绝对基准目录，条目为相对路径。不同分组即使同父目录也不合并。
- **可选 Skill 接入**：`rules.skills` 只执行 glob 匹配与 `SKILL.md` 元数据收集，按组输出 `name — description` 与相对入口；不内联、不复制资源、不修改各 Agent 原生 Skill 目录。
- **只读边界**：`check` 不修改 `AGENTS.md` / `CLAUDE.md` 或其他受版本控制的生成物；配置的规则文档缺失或不一致按错误处理。
- **`agents` facet**：默认覆盖当前仓全部配置输出的一致性（含 Skill 索引过期）；加 `--workspace` 时同时覆盖嵌套子仓规则文档、规则脚本 / 依赖 / submodule / project 模板检查。
- **`rules` facet**：覆盖规则文件校验与规则仓结构检查（主题目录、链接、submodule 挂载、project 头部、明文令牌）以及 `rules.skills` 分组校验；规则文档校验按配置的 `outputs` 执行。
- **`components` / `i18n` / `sub-components` facet**：组件目录结构与示例、i18n 语言包与示例文案、复合组件 `subComponents` 实现与文档；组件目标自动启用，普通仓库按需运行或通过 `--only` 显式选择。

## 编程 API

包根（`@uilo/cli-rules`）导出带类型声明的高层 API；CLI 子命令实现不公开：

```ts
import {
  agentsBodyBytes,
  buildRuleDocuments,
  collectRules,
  collectSkills,
  composeAgents,
  isRulesRepo,
  parseFrontmatter,
  readRulesConfig,
  RULE_DOCUMENT_FILES,
  ruleOutputFiles,
  validateRules,
  writeAgentsIndex,
} from '@uilo/cli-rules';

const { rules } = collectRules(process.cwd(), { useCache: false });
const config = readRulesConfig(process.cwd());
const files = ruleOutputFiles(config);
const skills = collectSkills(process.cwd(), config);
buildRuleDocuments(process.cwd(), rules, config);
```

- `parseFrontmatter(text)`：解析 `---` frontmatter，返回 `{ meta, body, hash }` 或 `null`。
- `isRulesRepo(root)`：判断是否为规则源仓库（`package.json` name 为 `agent-rules`）。
- `collectRules(root, options?)`：扫描 public / project / local 三层规则，返回 `{ rules, missing, stats }`；`options` 支持 `stateDir`、`includeLocal`、`useCache`。
- `collectSkills(root, config?)`：按规范化 `rules.skills` 的每个 glob 分组收集 `SKILL.md`，返回 `{ groups, errors }`；每个 group 含 `name`、`glob`、统一绝对 `baseDir` 与按 `name` / 路径排序的 `skills`（含 `path` 与相对 `entry`）。不复制、不内联、不分发 Skill。
- `readRulesConfig(root)`：读取并规范化 `uilo.config.*` 的 `rules` 段（兼容兜底旧 `rules.config.*`），返回 `{ always, resident, outputs, skills, error }`。
- `ruleOutputFiles(config)`：返回配置的规则文档输出列表，未配置时回退 `['AGENTS.md']`。
- `validateRules(root, options?)`：返回 `{ errors, rules }`，不修改文件；同时校验 `rules.skills` glob 匹配与 Skill 元数据。
- `composeAgents(root, rules, config, options?)`：返回规则文档全文（分组规则索引、按 glob 分组的 Skill 索引与本地绝对基准目录）；`withIndex: false` 时不计两类索引。
- `agentsBodyBytes(root, rules, config)`：返回不含规则索引与 Skill 索引时的 UTF-8 字节数。
- `buildRuleDocuments(root, rules, config, options?)`：预检配置与 Skill 后按配置（或 `options.files` 覆盖）构建规则文档，返回变化文件列表；`dryRun: true` 不写盘。
- `writeAgentsIndex(root, rules, config, file?)`：兼容的单文件写入 API，原子写入 `AGENTS.md`（或指定文件）并返回绝对路径。
- `RULE_DOCUMENT_FILES`：支持的规则文档文件名常量 `['AGENTS.md', 'CLAUDE.md']`。
- `RULE_THEME_NAMES`：内置规则主题目录名常量。类型 `RuleSkillGroup`、`RuleSkillSource`、`NormalizedSkillGroup`、`SkillEntry`、`SkillGroup`、`CollectSkillsResult` 见 API 参考。

完整函数签名、字段说明见文末 API 参考。

## CI 与发布检查

```bash
# CI 只读校验：单进程聚合全部适用检查
pnpm exec uilo-rules check

# 只校验指定 facet，并输出机器可读 JSON
pnpm exec uilo-rules check --only rules,agents --json

# monorepo 同时校验嵌套规则仓
pnpm exec uilo-rules check --only agents --workspace --json

# 本地构建规则文档（默认命令；不要在 CI 中替代只读 check）
pnpm exec uilo-rules build
pnpm exec uilo-rules build --workspace
```

- 子仓独立安装后可通过 `uilo-rules build` 生成规则文档，并用 `uilo-rules check` 校验 `uilo.config.*` 的 `rules` 段、规则文档与组件结构；根仓 `pnpm test:rules` 会覆盖本包测试与规则链路。
- 修改构建或校验行为需同步补充本包测试与根仓规则测试。

## 约定

- 规则正文遵循 Agent Skills 规范，扩展字段只能放入 `metadata`。
- 生成的 `AGENTS.md` / `CLAUDE.md` 只在本地写入统一绝对基准目录（gitignored，不入库）；规则源、配置与条目始终使用仓库相对路径；本地规则与 `AGENTS.local.md` 不参与公共索引；生成物加入 `.gitignore`。
- 输出文件仅由配置 `rules.outputs` 决定（`AGENTS.md` / `CLAUDE.md`），不要用脚本或手工复制替代构建。
- `rules.skills` 是可选附加扩展：仅生成 Skill 索引，不复制、不安装、不分发、不执行 Skill；一个 glob 对应一个独立分组与独立基准目录。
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

校验 frontmatter 规范、重复 id/name、规则配置与规则文档体积上限。

| 参数       | 类型                   | 默认值 | 说明         |
| ---------- | ---------------------- | ------ | ------------ |
| `root`     | `string`               | —      | 仓库根目录。 |
| `options?` | `ValidateRulesOptions` | —      | 校验选项。   |

**返回值**：`ValidateRulesResult` — 错误列表与规则。

#### `composeAgents`

```ts
composeAgents(root: string, rules: RuleEntry[], config: RulesConfigResult, options?: ComposeAgentsOptions): string
```

生成规则文档全文（必读门禁、项目规则、常驻正文、本地规则与按需索引）。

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

计算规则文档不含按需索引时的字节数。

| 参数     | 类型                | 默认值 | 说明         |
| -------- | ------------------- | ------ | ------------ |
| `root`   | `string`            | —      | 仓库根目录。 |
| `rules`  | `RuleEntry[]`       | —      | 已收集规则。 |
| `config` | `RulesConfigResult` | —      | 规范化配置。 |

**返回值**：`number` — UTF-8 字节数。

#### `ruleOutputFiles`

```ts
ruleOutputFiles(config: RulesConfigResult): RuleDocumentTarget[]
```

读取配置的规则文档输出目标；未配置时回退 `AGENTS.md`。

| 参数     | 类型                | 默认值 | 说明         |
| -------- | ------------------- | ------ | ------------ |
| `config` | `RulesConfigResult` | —      | 规范化配置。 |

**返回值**：`RuleDocumentTarget[]` — 输出文件名列表。

#### `collectSkills`

```ts
collectSkills(root: string, config?: Partial<RulesConfigResult>): CollectSkillsResult
```

按配置的 glob 分组收集已有 SKILL.md 元数据与统一绝对基准目录（不复制、不内联）。

| 参数      | 类型                         | 默认值 | 说明         |
| --------- | ---------------------------- | ------ | ------------ |
| `root`    | `string`                     | —      | 仓库根目录。 |
| `config?` | `Partial<RulesConfigResult>` | —      | 规则配置。   |

**返回值**：`CollectSkillsResult` — 分组结果与校验错误。

#### `buildRuleDocuments`

```ts
buildRuleDocuments(root: string, rules: RuleEntry[], config: RulesConfigResult, options?: BuildRuleDocumentsOptions): RuleDocumentChange[]
```

按配置构建规则文档（AGENTS.md / CLAUDE.md），原子写入变化文件。

| 参数       | 类型                        | 默认值 | 说明         |
| ---------- | --------------------------- | ------ | ------------ |
| `root`     | `string`                    | —      | 仓库根目录。 |
| `rules`    | `RuleEntry[]`               | —      | 已收集规则。 |
| `config`   | `RulesConfigResult`         | —      | 规范化配置。 |
| `options?` | `BuildRuleDocumentsOptions` | —      | 构建选项。   |

**返回值**：`RuleDocumentChange[]` — 变化文件列表；dry-run 时不写盘。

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

| 变量                  | 类型                            | 值  | 说明                   |
| --------------------- | ------------------------------- | --- | ---------------------- |
| `RULE_DOCUMENT_FILES` | `readonly RuleDocumentTarget[]` | —   | 支持的规则文档文件名。 |
| `RULE_THEME_NAMES`    | `readonly string[]`             | —   | 内置规则主题目录名。   |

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

#### `RuleDocumentTarget`

规则文档输出目标。

```ts
'AGENTS.md' | 'CLAUDE.md';
```

#### `RuleSkillGroup`

规则 Skill 分组配置。

| 字段       | 类型                 | 默认值 | 说明                                                   |
| ---------- | -------------------- | ------ | ------------------------------------------------------ |
| `name`     | `string`             | `—`    | 分组名。                                               |
| `glob`     | `string`             | `—`    | 仓库根相对正向 glob；命中目录时读取该目录根 SKILL.md。 |
| `exclude?` | `string \| string[]` | `—`    | 仓库根相对排除 glob。                                  |

#### `RuleSkillSource`

Skill 配置项：分组对象或 glob 字符串简写。

```ts
RuleSkillGroup | string;
```

#### `NormalizedSkillGroup`

规范化后的 Skill 分组配置。

| 字段      | 类型       | 默认值 | 说明                                 |
| --------- | ---------- | ------ | ------------------------------------ |
| `name`    | `string`   | `—`    | 分组名。                             |
| `glob`    | `string`   | `—`    | 规范化后的仓库根相对正向 glob。      |
| `exclude` | `string[]` | `—`    | 规范化后的仓库根相对排除 glob 列表。 |

#### `RulesConfigResult`

`uilo.config.*` 的 `rules` 段读取结果（兼容旧 `rules.config.*`）。

| 字段       | 类型                     | 默认值 | 说明                                             |
| ---------- | ------------------------ | ------ | ------------------------------------------------ |
| `always`   | `string[]`               | `—`    | always 规则 ID。                                 |
| `resident` | `string[]`               | `—`    | resident 规则 ID。                               |
| `outputs`  | `RuleDocumentTarget[]`   | `—`    | 构建输出的规则文档；省略时默认 `['AGENTS.md']`。 |
| `skills`   | `NormalizedSkillGroup[]` | `—`    | 规范化后的 Skill glob 分组。                     |
| `error`    | `string \| null`         | `—`    | 配置加载或校验错误；成功为 null。                |

#### `SkillEntry`

单个 Skill 条目摘要。

| 字段           | 类型     | 默认值 | 说明                                   |
| -------------- | -------- | ------ | -------------------------------------- |
| `name?`        | `string` | `—`    | Agent Skills name。                    |
| `description?` | `string` | `—`    | 触发说明。                             |
| `path`         | `string` | `—`    | 相对仓库根目录的 SKILL.md 路径。       |
| `entry`        | `string` | `—`    | 相对所属分组基准目录的 SKILL.md 入口。 |

#### `SkillGroup`

Skill glob 分组结果。

| 字段      | 类型           | 默认值 | 说明                             |
| --------- | -------------- | ------ | -------------------------------- |
| `name`    | `string`       | `—`    | 分组名。                         |
| `glob`    | `string`       | `—`    | 规范化 glob。                    |
| `baseDir` | `string`       | `—`    | 统一绝对基准目录。               |
| `skills`  | `SkillEntry[]` | `—`    | 按 name / 路径稳定排序的 Skill。 |

#### `CollectSkillsResult`

Skill 收集结果。

| 字段     | 类型           | 默认值 | 说明                              |
| -------- | -------------- | ------ | --------------------------------- |
| `groups` | `SkillGroup[]` | `—`    | 按配置顺序返回的有效分组。        |
| `errors` | `string[]`     | `—`    | 配置、glob 匹配与元数据校验错误。 |

#### `BuildRuleDocumentsOptions`

规则文档构建选项。

| 字段      | 类型       | 默认值 | 说明                                         |
| --------- | ---------- | ------ | -------------------------------------------- |
| `dryRun?` | `boolean`  | `—`    | 只计算变化，不写盘。                         |
| `files?`  | `string[]` | `—`    | 覆盖构建文件列表；省略时使用配置的 outputs。 |

#### `RuleDocumentChange`

单个规则文档构建结果。

| 字段     | 类型                                     | 默认值 | 说明                   |
| -------- | ---------------------------------------- | ------ | ---------------------- |
| `code`   | `'agents/generated' \| 'agents/updated'` | `—`    | 诊断代码。             |
| `path`   | `string`                                 | `—`    | 相对仓库根目录的路径。 |
| `action` | `'write' \| 'update'`                    | `—`    | 写入动作。             |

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

生成规则文档选项。

| 字段         | 类型      | 默认值 | 说明                                           |
| ------------ | --------- | ------ | ---------------------------------------------- |
| `withIndex?` | `boolean` | `—`    | 是否包含按需规则索引与 Skill 索引，默认 true。 |
