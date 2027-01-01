# AGENTS.md Builder @uilo/cli-agents-md

[English](https://github.com/UiloOrg/cli-agents-md/blob/main/README.md) | 简体中文

按配置的文档源构建 AGENTS.md / CLAUDE.md 规则文档（inline 正文、必读门禁、规则按需索引、非规则文档从属指针与独立生成索引），并提供规则与组件结构校验。

**何时使用**：生成规则文档、接入公共规则主题或接入已有项目、分层管理参考/手册/记录文档、接入已有 Skill 或其他文档目录、同步子仓索引，或在提交前 / CI 中检查规范时使用。

- 分类：命令行
- 仓库：[UiloOrg/cli-agents-md](https://github.com/UiloOrg/cli-agents-md)
- 文档：[uiloorg.github.io/cli/zh-CN/cli/cli-agents-md](https://uiloorg.github.io/cli/zh-CN/cli/cli-agents-md)

## 安装

```bash
pnpm add @uilo/cli-agents-md
```

默认命令为 `build`：`uilo-agents-md` 无子命令等价于 `uilo-agents-md build`。`check` 只有显式调用时才执行校验，不会修改生成物。

## 规则越来越多之后

规则会随着项目一起增长。起初，几条约定直接写进 `AGENTS.md` 就够了；随着工作流、检查清单、Skill 和领域说明不断积累，入口文档会越来越长，每次任务都要先读大量与当前目标无关的内容，真正需要遵守的约束反而容易被稀释。

把这些文档移到 `docs/` 能缩短入口，却会带来新的断层：Agent 不知道有哪些文档、什么任务下该读，以及基准目录在哪里。规则被下沉后，往往也就不再被读到。

`uilo-agents-md` 在入口中保留三类信息：必须常驻的短约束、操作前必须读取的门禁，以及带 `description` 的按需索引。规则没有被删除，只是从“每次全部加载”变成“需要时能够找到并读取”。

入口正文预算默认 16384 字节，可通过 `rules.limit` 调整。预算只计算生成说明、必读门禁与 inline 正文，不包含按需索引；按需索引仍会随入口文档进入上下文，需要控制条目数量与 `description` 长度。

## 何时使用

- 把仓库里的 Markdown（规则、Skill、说明）按需暴露给编码代理，并生成 / 校验 `AGENTS.md`、`CLAUDE.md`。
- 在 monorepo 中同步嵌套规则仓，并在提交前或 CI 中检查规则文档与组件结构。
- **不用于**把规则分发到各代理的原生目录（`.cursor/rules`、`.claude/skills` 等），也不管理 MCP、命令、hooks 或 import/convert；这类多工具同步由 rulesync、Ruler 等工具负责。本工具可与它们互补：先把文档收拢为统一源并生成标准入口文档，再交给分发工具或直接使用。

## 核心优势

- **文档源与索引分层**：`rules.sources` 统一扫描规则与非规则文档；`name` 分组、`desc?` 指导代理使用、`glob` / `exclude?` 控制范围、`inline?` 控制内联、`custom?` 标记项目定制层、`index?` 声明独立生成索引路径并标识外置索引非规则文档；非规则文档区分共享与 `*.local` 本机层；不按 Skill 类型特判。
- **零配置即可使用**：省略 `sources` 使用内置默认源（项目说明、公共规则、项目定制、私有规则、项目规则、项目规则定制、本地说明、本地规则，以及共享/本机非规则源）；默认源缺失不报错，本机内容仅在本地存在时自动包含。
- **按需读取，节省上下文**：文档 ID 取 `glob` 通配符路径段；每组只声明一次绝对基准目录，条目只写 `id — description`；按需索引不计入 `rules.limit` 正文预算（默认 16KB）；非规则文档的独立生成索引同样按需读取。
- **非规则文档从属规则**：声明 `index` 的外置索引源不进入规则索引；每篇非规则文档通过 `relatedRules` 关联规则 ID，构建器在对应规则索引条目下生成聚合指针（`↳ 参考/手册/记录：<index 路径>（相关 N 项）`），不生成前置文档总入口；无关联/悬空关联失败。
- **配置可移植，产物含绝对路径**：配置与规则源推荐仓库相对路径；gitignored 的 `AGENTS.md` / `CLAUDE.md` 输出绝对路径，不把机器路径写回源或配置。
- **三级读取职责**：`always` 生成顶部必读门禁；`inline`（`true` 或选择器数组）直接输出正文；其余进入按需索引。
- **集中预检、可复现**：配置、扫描、frontmatter、重复/冲突、基准目录、越界、未匹配与正文预算在 `build` 预检与 `check` 中报错；原子写入、幂等，`check` 只读。

## 三种读取层级与上下文行为

三种层级不仅决定生成方式，也决定文档进入 agent 上下文的时机与存活时间：

| 层级                  | 生成位置                                           | 进入上下文的方式                                             | 压缩与保留                                                  | 适用内容                                     |
| --------------------- | -------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------- | -------------------------------------------- |
| 内联（`inline`）      | 直接写入 `AGENTS.md` / `CLAUDE.md` 正文            | 随入口规则文档进入系统提示/高优先级上下文                    | **优先级最高**；在多数 agent 中不会被普通的上下文压缩裁剪掉 | 必须始终生效的短规则、项目说明、关键红线     |
| 必读（`always`）      | 顶部必读门禁 + 绝对文件路径                        | agent 按门禁使用普通文件读取工具读取，作为工具结果进入上下文 | 会参与上下文压缩，可能在长会话中被摘要或裁剪                | 操作前必读、但不必常驻上下文的文档体系与流程 |
| 按需（索引）          | 分组索引 `id — description` + 绝对基准目录         | agent 根据 `description` 判断与当前任务相关后才读取          | 未命中不读取；命中后同样作为工具结果，可能被压缩            | 大量组件、领域规则与参考资料                 |
| 非规则文档（`index`） | 规则索引条目下的聚合关联指针；独立生成索引按需读取 | 命中关联规则后，先按需读取对应生成索引再读文档全文           | 与按需规则相同；索引带关联规则、更新时间与核验信息          | 当前实现/接口参考、操作手册、状态记录        |

因此：最关键、必须持续生效的约束放 `inline`；需要 agent 主动读取但不必常驻的规则放 `always`；体积大、按任务筛选的文档保持索引并按需读取。`rules.limit` 正文预算针对内联正文、必读门禁与构建说明，不包含按需索引。外置索引非规则文档不进入规则索引、不抢占规则层级，只作为其关联规则条目下的从属引用指向独立生成索引。

## 按需读取的边界与向量检索

按需读取是“入口可发现 + Agent 主动读取”的渐进式披露，不是自动语义检索。它依赖清晰的 `description`、稳定的基准目录与 Agent 遵循入口说明；命中后仍会占用上下文，也不保证每条规则都会被读取，不能替代必须常驻的红线。

与向量检索的区别：`uilo-agents-md` 不建立向量库，也不做分块相似度召回；它把“有哪些文档、每组从哪里读取、各自适合什么任务”写入可审阅的静态入口，由 Agent 在任务中按需打开完整文件。完整读取能保留规则之间的顺序、层级和相邻约束。

对于仓库里数量可控、要求精确、需要随版本审阅的规则与流程，这种确定性索引更可预测，也不需要额外服务。向量检索更适合无法提前枚举、语义问题模糊的海量非结构化资料；它不保证命中关键红线，因此不应替代 `inline` 与 `always` 门禁。两者可以并存：规则入口由 `uilo-agents-md` 组织，大语料检索交给独立工具。

## 设计思路

- **统一模型**：所有文档共用 `sources` 扫描、frontmatter、ID、索引与校验流程；是否声明 `index` 决定规则文档或外置索引非规则文档，不为 Skill 或说明文件维护多套扫描分支。
- **默认开箱即用，显式即全量**：不写 `sources` 使用默认源；显式 `sources` 完整接管，不做隐式合并；修改默认用 `composeConfig(defaultRules, ...)` 与 `ops` / `customize` 表达。
- **可预测的上下文预算**：ID 只保留通配符路径段，每组基准目录只写一次；必读与 inline 正文受 `rules.limit`（默认 16KB）约束，大文档留给按需索引。
- **稳定标准输出**：只生成 `AGENTS.md` / `CLAUDE.md`，不跟随各工具私有格式扩散；需要原生分发时与 rulesync / Ruler 组合。
- **错误前置与幂等**：所有配置与扫描问题在写盘前失败；`build` 原子写入且重复执行无变化，`check` 不修改任何文件。

## 快速开始

```bash
pnpm add -D @uilo/cli-agents-md @uilo/config

# 按配置构建规则文档（默认命令，可省略 build）
pnpm exec uilo-agents-md

# monorepo 同时构建嵌套规则仓的规则文档
pnpm exec uilo-agents-md build --workspace

# 显式只读校验（CI 门禁）
pnpm exec uilo-agents-md check
```

## 接入公共规则主题（建议）

本包只负责按配置构建与校验，不内置规则正文。建议按项目类型接入对应的公共规则主题，不必一次挂载全部主题：

| 项目情况                             | 建议接入的主题                                                               |
| ------------------------------------ | ---------------------------------------------------------------------------- |
| 任意仓库                             | `core`：架构与仓库边界、代码与函数规范、版本与兼容、配置与文档体系           |
| 有单元测试、集成测试、E2E 或 CI 门禁 | `testing`：测试框架、测试环境与纪律、覆盖率、发布前必测                      |
| 浏览器前端、页面或组件库             | `frontend`：样式、组件、文档与示例、国际化、页面、浮层、移动端、状态与骨架屏 |
| 发布 npm 包、应用版本或部署流程      | `release`：发布与更新、运维与发布                                            |
| monorepo、多子仓或并行代理协作       | `workspace`：批处理与子代理并发协作                                          |

按需挂载中文公开主题（同一 workspace 只挂一种语言版本，避免文档 ID / `name` 重复）：

```bash
git submodule add git@github.com:UiloOrg/agent-rules-core-zh.git docs/agents/core
git submodule add git@github.com:UiloOrg/agent-rules-testing-zh.git docs/agents/testing
git submodule add git@github.com:UiloOrg/agent-rules-frontend-zh.git docs/agents/frontend
git submodule add git@github.com:UiloOrg/agent-rules-release-zh.git docs/agents/release
git submodule add git@github.com:UiloOrg/agent-rules-workspace-zh.git docs/agents/workspace
git submodule update --init --recursive
```

只接入实际需要的主题；`docs/agents` 为空时也可直接挂载公开父仓 `UiloOrg/agent-rules-zh`（英文环境使用对应语言仓），但不要同时挂载多个语言版本。

已有项目已有手写 `AGENTS.md` / `CLAUDE.md` 或 `docs/agents` 规则时，先把仓库特有内容迁到项目层，再挂载公共主题，完整步骤见[已有项目接入指南](https://uiloorg.github.io/cli/zh-CN/guide/agents-md/existing-project)。

## 最小可运行项目

默认文档源约定布局：

```text
project/
├── package.json
├── uilo.config.ts
├── AGENTS.project.md            # 默认 inline 源：原样内联
├── AGENTS.local.md              # 可选默认 inline 源（本机）
├── AGENTS.md                    # 由 uilo-agents-md build 生成（默认输出）
├── CLAUDE.md                    # 可选：配置 outputs 后生成
├── docs/agents/
│   └── core/document-system.md
├── docs/agents.custom/          # 可选：项目定制（与公共规则同 ID 的差异）
│   ├── core/document-system.md
│   └── private/                 # 可选：无公开基线的完整私有规则
├── docs/agents.project/         # 可选：项目独立规则
├── docs/agents.project.custom/  # 可选：项目规则定制（target = 项目规则）
├── docs/agents.local/           # 可选：本机规则
├── docs/reference/              # 可选：共享参考（生成 docs/reference/index.md）
├── docs/runbooks/               # 可选：共享手册（生成 docs/runbooks/index.md）
├── docs/records/                # 可选：共享记录（生成 docs/records/index.md）
├── docs/reference.local/        # 可选：本机参考（不提交，生成目录内 index.md）
├── docs/runbooks.local/         # 可选：本机手册（不提交，生成目录内 index.md）
└── docs/records.local/          # 可选：本机记录（不提交，生成目录内 index.md）
```

```ts
// uilo.config.ts
import { defineUiloConfig } from '@uilo/config/docs';
import { defineRulesConfig } from '@uilo/config/rules';

export default defineUiloConfig({
  rules: defineRulesConfig({
    always: ['core/document-system'],
    outputs: ['AGENTS.md', 'CLAUDE.md'],
  }),
});
```

```md
---
name: core-rules
description: 在任何操作前读取的文档体系说明。
---

# 文档体系

正文内容。
```

`AGENTS.project.md` 写项目差异；跨项目共享的 Uilo 项目差异放 `docs/agents.custom/`（与公开规则同 ID）；无法公开的完整规则放 `docs/agents.custom/private/`。`AGENTS.local.md`、`docs/agents.local/` 为本机内容，不提交。生成的规则文档勿手改。

## 规则配置

在仓库根按 `uilo.config.ts` > `uilo.config.mjs` > `uilo.config.js` > `uilo.config.json` 顺序读取第一个存在的文件的 `rules` 段，不向父目录搜索；都缺失时视为空配置：

| 字段              | 说明                                                                                                                                |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `always`          | 必读选择器数组：文档 ID、仓库根相对路径或仓库内绝对路径；生成“必读门禁”并输出绝对文件路径，不进入索引；重复 ID 全部命中；未命中跳过 |
| `outputs`         | 构建输出的规则文档，仅支持 `AGENTS.md` / `CLAUDE.md`；省略默认 `['AGENTS.md']`，非法、空数组或重复会校验失败                        |
| `sources`         | 文档源数组，每项 `{ name, desc?, glob, exclude?, inline?, custom?, optional?, index?, relatedRules? }`；省略时使用内置默认源        |
| `limit`           | 规则入口正文预算（UTF-8 字节，正整数）；省略默认 `16384`；只统计生成说明、必读门禁与 inline 正文                                    |
| `totalLimit`      | 生成规则文档总大小预算（UTF-8 字节，正整数，含索引与关联指针）；省略默认 `32768`                                                    |
| `indexLimit`      | 规则按需索引条目数上限（正整数）；省略默认 `120`                                                                                    |
| `purity`          | 是否校验规则文档不含状态/记录性标记（当前实现、待实现、待办、未接入、日期、最后更新等）；布尔值，默认 `false`                       |
| `locale`          | 可选当前规则语言声明（如 `zh-CN` / `en-US`）；仅声明，不隐式扫描其他语言目录                                                        |
| `selectorAliases` | 规范选择器（ID / `.md` 路径 / glob）到当前语言实际选择器的映射；值可为字符串或字符串数组（一对多）                                  |
| `pathAliases`     | 规范仓库路径到当前语言实际路径的映射；作用于 `always` / `inline`、source `glob` / `exclude` / `index` 与 `relatedRules`             |
| `error`           | 读取结果中的加载/配置错误；成功为 `null`                                                                                            |

规则文档正文预算默认 16384 字节，可通过 `rules.limit` 调整；`build` 预检与 `check --only rules` 超限时按 inline 源提示体积明细并失败。按需索引不计入正文预算，但仍随入口文档进入上下文并占用上下文；`rules.totalLimit`（默认 32KB）限制生成总大小，`rules.indexLimit`（默认 120）限制规则索引条目数，`rules.purity: true` 时规则文档出现状态/记录性标记会失败。

```ts
rules: defineRulesConfig({
  // 可选：入口正文预算（UTF-8 字节），默认 16384；不含按需索引
  limit: 24 * 1024,
  always: ['core/document-system'],
});
```

### 文档源 `rules.sources`

`sources` 通过是否声明 `index` 区分规则文档与外置索引非规则文档，统一按 glob 扫描；外置索引非规则文档不进入规则索引，而是挂到 `relatedRules` 指向的规则索引条目下，并生成独立按需索引：

```ts
import { defineRulesConfig } from '@uilo/config/rules';

rules: defineRulesConfig({
  always: ['core/document-system', 'docs/agents/engineering/code-style.md'],
  outputs: ['AGENTS.md', 'CLAUDE.md'],
  sources: [
    { name: '项目说明', glob: 'AGENTS.project.md', inline: true },
    {
      name: '公共规则',
      desc: '按 description 判断是否与当前任务相关后读取基准目录下对应 `.md` 全文。',
      glob: 'docs/agents/**/*.md',
      exclude: ['**/README.md', '**/AGENTS.md'],
    },
    {
      name: '项目规则',
      glob: 'docs/agents.project/**/*.md',
      exclude: ['**/README.md', '**/AGENTS.md'],
    },
    {
      name: '项目 Skill',
      desc: '按 description 判断任务相关后读取基准目录下 `<id>/SKILL.md` 及其目录内资源；未命中不必读取。',
      glob: 'skills/*/SKILL.md',
      exclude: ['skills/archive/**'],
    },
    {
      name: '项目参考',
      desc: '核对架构、接口、清单与当前实现时使用（非规则）。',
      glob: 'docs/reference/**/*.md',
      index: 'docs/reference/index.md',
      optional: true,
    },
    {
      name: '项目记录',
      desc: '仅查看进度、就绪度、缺口与状态时使用（非规则）。',
      glob: 'docs/records/**/*.md',
      index: 'docs/records/index.md',
      optional: true,
    },
  ],
});
```

- `name` 必填且全局唯一，是索引分组标题。
- `desc` 可选：省略继承统一默认说明（按 description 判断相关性，命中后读取基准目录下对应文件全文）；使用方式不同（如 Skill）时覆盖该组说明；非规则源必须提供 `desc` 作为触发说明。
- 声明 `index` 时为外置索引非规则源：必须提供 `desc` 与仓库内 `.md` 相对路径 `index`（不能含通配符或 `..`），不支持 `inline` / `custom`，不进入规则索引、不参与 `always`、不能作为 `custom` target；`kind` 字段已移除。
- 非规则文档区分共享与本机：跨设备通用的实现、接口、流程与状态放 `docs/reference|runbooks|records` 并提交；设备路径、账号、环境差异、本机状态等放 `docs/reference.local|runbooks.local|records.local`，不提交并加入本机 ignore；共享文档不得写本机专属内容。
- 非规则文档 frontmatter 遵循 Agent Skills 字段，并通过 `metadata.relatedRules`（或 source 级 `relatedRules`）关联至少一个已存在规则 ID（否则构建失败）；`metadata.updated`、`metadata.source`、`metadata.verify` 可选，供记录与核验使用。
- 非规则文档只以关联指针形式出现在匹配规则的索引条目下（`↳ 参考/手册/记录：<index 路径>（相关 N 项）`，按规则聚合计数）；不生成独立前置文档总入口；生成索引文件包含关联规则、更新时间、来源与核验信息，由 `build` 自动写入；只读 `check` 在内存计算并校验其与源规则一致，不要求也不写入被忽略的索引文件；所有配置的 `index` 路径自动排除出扫描，生成索引不手写、不提交。
- `glob` 必填，支持非空字符串或字符串数组；`exclude` 可选，字符串或字符串数组；支持 `*`、`**`、`?`、`{a,b}`。
- `glob` / `exclude` 支持仓库根相对模式或仓库内绝对模式；禁止 `~`、`..` 与越出仓库根；绝对路径越界报错。
- 产生索引的源（`inline !== true`）必须包含通配符，且同组多个 glob 必须共享同一绝对基准目录（第一个通配符之前的静态前缀）；否则报错。
- `inline` 支持三种形态：`false` / 省略（全部进入按需索引）、`true`（命中文件全部内联）、`string[]`（按选择器只内联组内部分文档）。选择器支持文档 ID（本组基准目录后的 ID）、仓库内相对/绝对 `.md` 路径、仓库根相对/绝对 glob；空数组与未命中任何文档的选择器报错。
- 内联文档直接输出正文且不进入索引；有 frontmatter 时校验并剥离为引用块说明，无 frontmatter（如 `AGENTS.project.md`）原样输出；多个文件按条目 ID／路径排序拼接。
- 文档 ID = `glob` 中通配符匹配到的路径段按顺序用 `/` 拼接并去掉 `.md`；无论多少通配符均不限制层级；固定字面段不入 ID。
- 同一文档只能有一个归属：同一 source 内 inline 命中后自动退出索引；跨 source 被多个 inline 命中、被多个索引源命中，或与 `always` 冲突时报错。
- 显式配置的源未匹配任何 `.md` 时默认报错；设 `optional: true` 允许缺失（内置默认源均为可选）。
- `custom` 标记项目定制层：`true` 默认对应 `公共规则`，`{ target: 'source名' }` 指向其他 source；与 `inline` 互斥，target 必须是存在、非 custom、非 inline 且命中至少一个文档的规则 source；非规则源不能作为 target。详细用法见下节。

### 跨语言适配（`rules.locale` / `selectorAliases` / `pathAliases`）

默认配置一律使用英文规范 ID / 路径 / glob，不依赖 `name` 跨语言匹配（`name` 允许中文/本地化且仅用于当前语言内引用）。实际规则路径或语言选择器不同时，用 `selectorAliases` 将规范选择器映射到当前语言实际选择器（值可为字符串或数组，支持一对多），用 `pathAliases` 映射规范路径；`locale` 仅作语言声明，禁止隐式扫描其他语言目录。解析顺序：先匹配规范英文选择器，未命中再展开 locale 别名，最后应用内置迁移期旧中文 ID 兼容映射；`optional` 源未命中跳过，非 `optional` 源未命中报错。

```ts
rules: defineRulesConfig({
  locale: 'zh-CN',
  selectorAliases: {
    'core/document-system': ['core/文档体系'],
    'docs/agents/core/*': ['docs/agents/core/*.md'],
  },
  pathAliases: {
    'docs/agents/core/task-execution.md': 'docs/agents/core/任务执行.md',
    'docs/reference/index.md': 'docs/参考/index.md',
  },
});
```

### 项目定制与接入（`rules.custom`）

公开通用规则与项目私有差异共用同一套文档 ID。定制文件与基础规则相对路径、文档 ID 相同，`description` 前缀为 `项目差异：`；工具自动为成对规则生成强制绑定文本，`always` 会把基础与定制文档同时送入必读门禁。

#### 方式一：零配置目录接入（推荐）

默认源已包含完整目录约定，不需要手写 `sources`：

```text
docs/agents/<theme>/<topic>.md                  # 公共规则（公开基线）
docs/agents.custom/<theme>/<topic>.md           # 项目定制：与公共规则同 ID 的差异
docs/agents.custom/private/<theme>/<topic>.md   # 私有规则：无公开基线的完整规则
docs/agents.project/<topic>.md                  # 项目独立规则
docs/agents.project.custom/<topic>.md           # 项目规则定制：target = 项目规则
docs/agents.local/<topic>.md                    # 本机规则（不提交）
docs/reference/<topic>.md                       # 共享参考（非规则，生成 docs/reference/index.md）
docs/runbooks/<topic>.md                        # 共享手册（非规则，生成 docs/runbooks/index.md）
docs/records/<topic>.md                         # 共享记录（非规则，生成 docs/records/index.md）
docs/reference.local/<topic>.md                 # 本机参考（非规则，不提交）
docs/runbooks.local/<topic>.md                  # 本机手册（非规则，不提交）
docs/records.local/<topic>.md                   # 本机记录（非规则，不提交）
```

```bash
pnpm add -D @uilo/cli-agents-md @uilo/config
pnpm exec uilo-agents-md build                # 生成 AGENTS.md
pnpm exec uilo-agents-md check --only rules   # 只读校验规则与配置
```

- 默认源顺序：项目说明 → 公共规则 → 项目定制 → 私有规则 → 项目规则 → 项目规则定制 → 本地说明 → 本地规则 → 项目参考 → 操作手册 → 项目记录 → 本地参考 → 本地手册 → 本地记录。
- 默认源全部 `optional: true`，未接入的目录自动跳过，不影响已有项目；自定义源要允许缺失需自行设置 `optional: true`。非规则生成索引自动排除出扫描，共享索引应加入忽略列表，本机非规则目录不提交。
- `README.md` / `AGENTS.md` 必须排除（默认源已排除；自定义源需显式写 `exclude`），否则缺少 frontmatter 会报错。
- 公开规则与定制规则分别来自不同 source，按组进入按需索引；源文件和挂载方式可以使用 git submodule 或普通目录。

#### 定制文件写法

公共规则 `docs/agents/core/security.md`：

```md
---
name: core-security
description: 在修改安全基线、鉴权或密钥存储时使用。
---

# 安全基线

……
```

项目定制 `docs/agents.custom/core/security.md`：

```md
---
name: core-security-custom
description: 项目差异：在修改安全基线、鉴权或密钥存储时使用。
---

# 安全基线（项目差异）

……
```

约束与行为：

- 相对路径与基础规则一致，文档 ID 相同（上例同为 `core/security`）；frontmatter `name` 必须全局唯一，建议 `<基础 name>-custom`。
- 定制 `description` 严格为 `项目差异：` + target 规则 `description` 原文（全角冒号，不改写、不省略）。
- 每个 `(target, 文档 ID)` 只允许一份定制；target 必须是非 custom、非 inline 且实际有命中文档的 source。
- 定制文件不允许 `inline`，全部进入按需索引；target 规则文件不得引用定制文件路径。
- `always` 按 ID 命中所有组：`always: ['core/security']` 时公开规则与定制规则同时写入门禁；未命中 ID 跳过。
- 定制源存在命中条目时，在 `## 按需索引` 下自动生成按 source 名输出的强制绑定文本（无需手工写入，例如）：

```text
规则绑定（强制）：
- 「项目定制」↔「公共规则」：同名 ID 必须成对读取；命中其中任一条时必须同时读取该 ID 在两组下的全部条目（无论位于必读门禁还是按需索引），缺少任一视为未执行该规则。
```

- 私有规则是普通 source（不设 `custom`），不要求与公开规则同 ID 或 `项目差异：` 前缀，默认放 `docs/agents.custom/private/**/*.md` 并进入普通索引分组。
- target 配置或文件不合法时 `build` 预检中止且 `check --only rules` 失败：target 不存在/无命中、target 是 custom 或 inline、`custom` 与 `inline` 同设、定制 ID 不在 target 中、`description` 不匹配模板、同一 target+ID 多份定制、target 文件引用定制路径。

#### 方式二：显式配置（自定义 source 名或 target）

不省略 `sources` 时完整替换默认源，需要列出项目实际使用的全部 source：

```ts
// uilo.config.ts
import { defineUiloConfig } from '@uilo/config/docs';
import { defineRulesConfig } from '@uilo/config/rules';

export default defineUiloConfig({
  rules: defineRulesConfig({
    always: ['core/security'],
    sources: [
      {
        name: '公共规则',
        glob: 'docs/agents/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
      },
      {
        name: '项目定制',
        custom: true, // 等价于 custom: { target: '公共规则' }
        glob: 'docs/agents.custom/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md', 'docs/agents.custom/private/**'],
        optional: true,
      },
      {
        name: '私有规则',
        glob: 'docs/agents.custom/private/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
        optional: true,
      },
      {
        name: '项目规则',
        glob: 'docs/agents.project/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
        optional: true,
      },
      {
        name: '项目规则定制',
        custom: { target: '项目规则' }, // 或 custom: true 默认指向 公共规则
        glob: 'docs/agents.project.custom/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
        optional: true,
      },
    ],
  }),
});
```

- 重命名了 `公共规则` 分组时，`custom: true` 的默认 target 会找不到；请写 `custom: { target: '你的公共规则 source 名' }`。
- 自定义源 `glob` / `exclude` 遵守仓库根相对或仓库内绝对路径规则；索引源 glob 必须含通配符且共享基准目录。

### 默认源

省略 `sources` 时使用内置默认源：

| 顺序 | `name`       | `glob`                               | 说明                                                           |
| ---- | ------------ | ------------------------------------ | -------------------------------------------------------------- |
| 1    | 项目说明     | `AGENTS.project.md`                  | `inline: true`，原样内联                                       |
| 2    | 公共规则     | `docs/agents/**/*.md`                | 排除 `README.md`/`AGENTS.md`                                   |
| 3    | 项目定制     | `docs/agents.custom/**/*.md`         | `custom: true`；排除 `README.md`、`AGENTS.md`、`private/`      |
| 4    | 私有规则     | `docs/agents.custom/private/**/*.md` | 排除 `README.md`/`AGENTS.md`；普通索引源                       |
| 5    | 项目规则     | `docs/agents.project/**/*.md`        | 排除 `README.md`/`AGENTS.md`                                   |
| 6    | 项目规则定制 | `docs/agents.project.custom/**/*.md` | `custom: { target: '项目规则' }`；排除 `README.md`/`AGENTS.md` |
| 7    | 本地说明     | `AGENTS.local.md`                    | `inline: true`，原样内联                                       |
| 8    | 本地规则     | `docs/agents.local/**/*.md`          | 排除 `README.md`/`AGENTS.md`                                   |
| 9    | 项目参考     | `docs/reference/**/*.md`             | 声明 `index`，生成 `docs/reference/index.md`                   |
| 10   | 操作手册     | `docs/runbooks/**/*.md`              | 声明 `index`，生成 `docs/runbooks/index.md`                    |
| 11   | 项目记录     | `docs/records/**/*.md`               | 声明 `index`，生成 `docs/records/index.md`                     |
| 12   | 本地参考     | `docs/reference.local/**/*.md`       | 本机专属，不提交；生成 `docs/reference.local/index.md`         |
| 13   | 本地手册     | `docs/runbooks.local/**/*.md`        | 本机专属，不提交；生成 `docs/runbooks.local/index.md`          |
| 14   | 本地记录     | `docs/records.local/**/*.md`         | 本机专属，不提交；生成 `docs/records.local/index.md`           |

规则源仓库（`package.json` name 为 `agent-rules`）默认源为 `**/*.md`（排除 `README.md`/`AGENTS.md`）。默认源均为可选源，缺失不报错；非规则生成索引路径自动排除出扫描，共享索引写入忽略，本机目录不入库。

### 修改默认配置

默认源在 `@uilo/config/rules` 以 `defaultRules`（普通项目）和 `defaultRulesRepo`（规则源仓库）导出，可直接作为 `@uilo/config` 的 `composeConfig` 基线修改，不需要手抄默认列表：

```ts
import { composeConfig, ops, append, map, removeBy } from '@uilo/config';
import { defineUiloConfig } from '@uilo/config/docs';
import { defaultRules, defineRulesConfig } from '@uilo/config/rules';

export default defineUiloConfig({
  rules: composeConfig(
    defaultRules,
    defineRulesConfig({
      always: ['core/document-system'],
      sources: ops(
        removeBy('name', '本地规则'),
        map((source) =>
          source.name === '公共规则'
            ? {
                ...source,
                desc: '按 description 判断任务相关后读取基准目录下 `.md` 全文。',
                exclude: [...(source.exclude ?? []), 'docs/agents/draft/**'],
              }
            : source,
        ),
        append({
          name: '项目 Skill',
          desc: '按 description 判断任务相关后读取基准目录下 `<id>/SKILL.md` 及资源。',
          glob: 'skills/*/SKILL.md',
          exclude: ['skills/archive/**'],
        }),
      ),
    }),
  ),
});
```

常见改法：

- **只改某条默认源**：用 `ops(map((source) => source.name === '公共规则' ? { ...source, ... } : source))` 精确修改，不需要复制整份列表。
- **追加 / 删除 / 排序**：用 `ops(append(...))`、`ops(removeBy('name', '本地规则'))`、`ops(prepend(...))` 或 `customize((sources) => ...)`；数组顺序决定 inline 正文顺序与索引分组顺序。
- **只内联组内部分文档**：在 `map` 中给目标源设置 `inline: ['security/baseline', 'docs/agents/engineering/function-split.md', 'docs/agents/testing/*.md']`；未选中的文档继续进入按需索引。
- **整组内联**：把目标源改为 `inline: true`（或追加 `{ name: '常驻规则', glob: 'docs/agents/security/*.md', inline: true }`）。
- **改必读或输出目标**：直接覆盖 `always`（ID、仓库相对路径或仓库内绝对路径）与 `outputs`（`AGENTS.md` / `CLAUDE.md`）；`defaultRules` 中 `always` 为 `[]`、`outputs` 为 `['AGENTS.md']`，并携带默认 `limit` / `totalLimit` / `indexLimit` / `purity`（`16384` / `32768` / `120` / `false`）。
- `defaultRules` 的默认源带 `optional: true`（缺失不报错），经 `composeConfig` 修改后仍保持；新追加的源默认必填、未匹配会报错。若完全自定义 `sources`（不基于 `defaultRules`），则以书写的 `sources` 完整替换默认源。

### 构建产物结构

生成说明 → 必读门禁 → 各 inline 正文（按 `sources` 顺序，组内按条目 ID／路径顺序）→ `## 按需索引`（按 `sources` 顺序分组）。

构建产物中的必读门禁与按需索引片段：

```md
> 生成物：由 `uilo-agents-md build` 按 `uilo.config.*` 的 `rules` 配置生成，勿手改；修改规则文档或配置后重新运行 `uilo-agents-md build` 重建。

# 必读门禁（强制，先于一切操作）

开始任何工作前必须按顺序执行，违反视为任务未完成：

1. 先输出必读清单（`core/document-system`），再开始任何操作。
2. 用读取工具逐个读取下列文件全文（不是摘要、不是目录、不是“系统提示里已有”）：
   - `/abs/project/docs/agents/core/document-system.md` — 启动必读全文。
3. 上下文压缩、会话恢复或发现遗漏时，必须重新读取。

## 按需索引

> 按各条目 description 判断是否与当前任务相关；命中后读取基准目录下对应文件全文，未命中不必通读。

### 公共规则

> 基准目录：`/abs/project/docs/agents`

- `engineering/code-style` — 写代码与提交前检查时读取
- `core/document-system` — 在新会话开始、规则冲突或修改规则时使用

### 项目规则

> 基准目录：`/abs/project/docs/agents.project`

- `项目规则` — 项目特定规则

### 项目 Skill

按 description 判断任务相关后读取基准目录下 `<id>/SKILL.md` 及其目录内资源；未命中不必读取。

> 基准目录：`/abs/project/skills`

- `uilo-kit` — 使用 @uilo/kit 开发组件与页面时加载
```

- 索引每组只声明一次绝对基准目录，条目只写文档 ID + `description`，不重复绝对路径或入口路径。
- `always` 命中的文档只在顶部必读门禁列出（输出绝对路径），不进入索引；`inline` 整组或选择器选中的文档直接进入正文且不进入索引。
- 全部配置与规则源只写仓库内相对路径；绝对路径只出现在本地 gitignored 生成物中。

## 命令与常用选项

```bash
uilo-agents-md                 # 默认：等价于 build
uilo-agents-md build [options] # 按配置构建规则文档，支持 --dry-run / --workspace
uilo-agents-md check [options] # 只读：运行当前目标适用的全部校验
```

### 构建命令（`build`）

- 按 `rules.outputs` 写出全部规则文档（默认只写 `AGENTS.md`）；内容由生成说明、必读门禁（`always`）、inline 源正文与按 `sources` 分组的索引组成。
- 每组索引只写一次绝对基准目录，条目只写文档 ID；必读门禁输出绝对文件路径。
- 原子写入、幂等；`--dry-run` 只输出计划、不写盘，有待写入文件时退出码为 `1`。
- `--workspace` 同时构建工作区内嵌套规则仓的规则文档；嵌套仓使用各自 `uilo.config.*` 的 `outputs`、`always` 与 `sources`，并把各自仓根解析为绝对路径。
- 构建先预检配置与 `sources` 扫描、frontmatter、重名/重复 ID、`always` 解析与正文预算；预检或超限失败不写盘。构建不执行组件或 i18n 校验；需要校验请显式运行 `uilo-agents-md check`。

### 检查命令（`check`）与 facet

`check` 用 `--only <list>` / `--skip <list>` 选择检查域；未指定时按目标自动启用适用 facet。`check` 始终只读。

| facet            | 检查内容                                                                                                                                                        | 说明 |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| `rules`          | frontmatter、配置校验、重复 name / ID / 文档路径、`always` 解析、规则文档体积；链接、主题目录、submodule 挂载、明文令牌、project 头部；`sources` 配置与扫描错误 | 只读 |
| `agents`         | 配置的全部规则文档（`AGENTS.md` / `CLAUDE.md`）与规则源一致性；加 `--workspace` 时纳入嵌套规则仓同步与规则仓结构检查                                            | 只读 |
| `components`     | 组件目录 `AGENTS.md`、`tests/`、中文示例配套的 `.en-US.vue`                                                                                                     | 只读 |
| `i18n`           | 组件 i18n 语言包与示例文案                                                                                                                                      | 只读 |
| `sub-components` | 复合组件 `subComponents` 规范、实现、测试与文档                                                                                                                 | 只读 |

### 全局选项与命令选项

- 全局选项：`--root <dir>` 目标仓库或组件目录（默认当前目录）；`--lang <locale>` 人类输出语言（默认 `en-US`）；`--json` 输出单个 JSON 文档；`--no-color` 禁用 ANSI 颜色；`-h, --help`；`-V, --version`。全局选项可位于命令前后。
- `build`：`--dry-run` 只展示将写入 / 更新的规则文档；`--workspace` 纳入嵌套规则仓。
- `check`：`--only <facets>`、`--skip <facets>`、`--categories <list>`（组件分类列表，仅 `components` facet 生效）、`--strict`（把 warning 提升为失败）、`--workspace`（把嵌套规则仓纳入 `agents` 检查）。`--only` 与 `--skip` 同时包含同一 facet 时返回退出码 `2`。

命令仅保留 `build`（默认）与 `check`；配置字段支持 `always`、`outputs`、`sources`、`limit`、`totalLimit`、`indexLimit` 与 `purity`。

### 输出与退出码

- 人类模式：诊断与构建动作输出到 stderr，成功摘要输出到 stdout；`--lang` 控制本地化文案。
- `--json`：stdout 只输出单个 JSON 文档（`schemaVersion: 1`、`command`、`ok`、`facets`、`summary`、`diagnostics`；`build` 另含 `fixes` 与可选 `dryRun`）。日志与警告写 stderr，不污染 stdout。
- 退出码：`0` 成功（`build` 无变化或全部写入成功；`check` 通过）；`1` `check` 失败 / `build --dry-run` 有待写入文件；`2` 用法错误、参数冲突、配置无法读取或内部异常。

### 输出与主流 Agent 兼容

| 产物        | 典型消费者                                         | 说明                                                                                                                                                              |
| ----------- | -------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md` | Codex、Kilo Code、Cursor 等读取 `AGENTS.md` 的代理 | 默认输出，通用入口                                                                                                                                                |
| `CLAUDE.md` | Claude Code                                        | Claude Code 也读取 `AGENTS.md`；若两者同时存在，Claude Code 优先读取 `CLAUDE.md`。需要同时生成时把它们放进同一 `outputs` 数组，保证内容一致，不要一份手改一份生成 |

`outputs` 默认只写 `AGENTS.md`；同时支持多个代理时配置 `outputs: ['AGENTS.md', 'CLAUDE.md']`，由同一次构建产出完全一致的内容。索引与必读门禁中的路径是绝对路径，适合本机直接打开；若要把产物提交入库或跨机使用，建议只提交配置与规则源，并在目标机器执行 `build`。

## 规则文档构建内容

| 字段            | 必填 | 约束                    | 说明                                                         |
| --------------- | ---- | ----------------------- | ------------------------------------------------------------ |
| `name`          | 是   | ≤64 字；推荐 kebab-case | 文档唯一名称，可按语言本地化，不能含空白/路径分隔符/控制字符 |
| `description`   | 是   | ≤1024 字                | 按需索引文案，供代理判断相关性                               |
| `license`       | 否   | 顶层字段                | 许可标识                                                     |
| `compatibility` | 否   | 顶层字段                | 兼容性声明                                                   |
| `metadata`      | 否   | 顶层字段                | 扩展字段唯一允许位置                                         |

- **通用文档源**：全部扫描文档统一校验 frontmatter，重复 `name`、组内重复 ID、同一文档跨索引源重复、缺少 frontmatter 均报错；inline 源有 frontmatter 时同样校验并剥离；外置索引源额外校验 `index/relatedRules`（`kind` 已移除）。
- **规则文档生成**：`build` 按 `rules.outputs` 逐个生成 `AGENTS.md` / `CLAUDE.md`，内容为生成说明、必读门禁（`always`）、inline 正文与按 `sources` 分组的规则按需索引（非规则文档只生成规则条目下的聚合关联指针），并同步写入各非规则源的独立生成索引；所有变化文件先写临时文件再原子替换，幂等且 `--dry-run` 不落盘。
- **索引基准目录**：每个 source 分组只出现一次绝对基准目录，条目只写文档 ID + description；不同分组即使同父目录也不合并。
- **只读边界**：`check` 不修改 `AGENTS.md` / `CLAUDE.md`、非规则生成索引或其他受版本控制的生成物；规则文档缺失/不一致按错误处理；非规则生成索引以内存计算校验，不要求磁盘文件存在。
- **`agents` facet**：默认覆盖当前仓全部配置输出的一致性并在内存校验非规则生成索引；加 `--workspace` 时同时覆盖嵌套子仓规则文档、规则脚本 / 依赖 / submodule / project 模板检查。
- **`rules` facet**：覆盖规则文件校验与规则仓结构检查（主题目录、链接、submodule 挂载、project 头部、明文令牌）以及 `sources` 配置、扫描、匹配与元数据校验；规则文档校验按配置的 `outputs` 执行。
- **`components` / `i18n` / `sub-components` facet**：组件目录结构与示例、i18n 语言包与示例文案、复合组件 `subComponents` 实现与文档；组件目标自动启用，普通仓库按需运行或通过 `--only` 显式选择。

## 编程 API

包根（`@uilo/cli-agents-md`）导出带类型声明的高层 API；CLI 子命令实现不公开：

```ts
import {
  agentsBodyBytes,
  buildRuleDocuments,
  collectRuleSources,
  collectRules,
  composeAgents,
  composeAuxiliaryIndex,
  composeAuxiliaryIndexes,
  DEFAULT_INDEX_LIMIT,
  DEFAULT_PURITY_PATTERNS,
  DEFAULT_RULE_LIMIT,
  DEFAULT_TOTAL_LIMIT,
  isRulesRepo,
  parseFrontmatter,
  readRulesConfig,
  RULE_DOCUMENT_FILES,
  RULE_SOURCE_KINDS,
  ruleBodyLimitError,
  ruleContentLimitErrors,
  ruleIndexEntryCount,
  ruleOutputFiles,
  validateRules,
  writeAgentsIndex,
} from '@uilo/cli-agents-md';

const config = readRulesConfig(process.cwd());
const { entries } = collectRuleSources(process.cwd(), config);
const files = ruleOutputFiles(config);
buildRuleDocuments(process.cwd(), entries, config);
```

- `parseFrontmatter(text)`：解析 `---` frontmatter，返回 `{ meta, body, hash }` 或 `null`。
- `isRulesRepo(root)`：判断是否为规则源仓库（`package.json` name 为 `agent-rules`）。
- `collectRuleSources(root, config?, options?)`：按 `rules.sources` 扫描，返回 `{ config, groups, auxiliaryGroups, inlineBlocks, entries, auxiliaryEntries, alwaysEntries, missing, errors, stats }`；规则组含 `name`、可选 `desc`、统一绝对 `baseDir` 与按 ID / 路径排序的 `entries`，非规则组另含 `index`；`entries` 含 `id`、`name`、`description`、`title`、`path`、`absPath`、`source`，非规则条目另含 `relatedRules`，并可选带 `updated`、`docSource`、`verify`。
- `collectRules(root, options?)`：扫描配置的索引文档（不含 inline 源正文），返回 `{ rules, missing, stats }`；`options` 支持 `stateDir`、`useCache`。
- `readRulesConfig(root)`：读取并规范化 `uilo.config.*` 的 `rules` 段，返回 `{ always, outputs, sources, limit, totalLimit, indexLimit, purity, error }`；`sources` 省略时展开为内置默认源，`limit` 默认 `16384`、`totalLimit` 默认 `32768`、`indexLimit` 默认 `120`、`purity` 默认 `false`。
- `ruleOutputFiles(config)`：返回配置的规则文档输出列表，未配置时回退 `['AGENTS.md']`。
- `validateRules(root)`：返回 `{ errors, rules }`，不修改文件；校验配置、sources 扫描、frontmatter、重复、规则/总大小与索引条目预算、可选 purity、非规则关联与记录元数据。
- `composeAgents(root, rules, config, options?)`：返回规则文档全文（必读门禁、inline 正文与规则按需索引；非规则文档只在匹配规则条目下生成聚合关联指针）；`withIndex: false` 时不计按需索引与关联指针。
- `composeAuxiliaryIndex(group)` / `composeAuxiliaryIndexes(root, groups)`：生成单个/全部非规则源的独立按需索引内容与文件清单。
- `ruleIndexEntryCount(scan)` / `ruleContentLimitErrors(root, scan, config)`：统计规则索引条目数、返回总大小/索引数/纯度等限制错误。
- `agentsBodyBytes(root, rules, config)`：返回不含按需索引时的 UTF-8 字节数。
- `ruleBodyLimitError(root, rules, config, inlineBlocks?)`：超过 `rules.limit` 时返回错误文本，否则返回 `null`。
- `buildRuleDocuments(root, rules, config, options?)`：预检配置、sources、预算与关联后按配置（或 `options.files` 覆盖）构建规则文档与非规则生成索引，返回变化文件列表；`dryRun: true` 不写盘。
- `writeAgentsIndex(root, rules, config, file?)`：兼容的单文件写入 API，原子写入 `AGENTS.md`（或指定文件）并返回绝对路径。
- `DEFAULT_RULE_LIMIT`：规则入口正文默认预算常量 `16384`（字节）；`DEFAULT_TOTAL_LIMIT` 为 `32768`，`DEFAULT_INDEX_LIMIT` 为 `120`。
- `RULE_SOURCE_KINDS`：兼容保留的文档源类型常量；`DEFAULT_PURITY_PATTERNS` 为默认规则纯度检测模式。
- `RULE_DOCUMENT_FILES`：支持的规则文档文件名常量 `['AGENTS.md', 'CLAUDE.md']`。
- `RULE_THEME_NAMES`：内置规则主题目录名常量。类型 `RuleSource`、`NormalizedRuleSource`、`RuleEntry`、`RuleSourceGroup`、`InlineSourceBlock`、`CollectRuleSourcesResult`、`RulesConfigResult` 等见 API 参考。

完整函数签名、字段说明见文末 API 参考。

## CI 与发布检查

```bash
# CI 只读校验：单进程聚合全部适用检查
pnpm exec uilo-agents-md check

# 只校验指定 facet，并输出机器可读 JSON
pnpm exec uilo-agents-md check --only rules,agents --json

# monorepo 同时校验嵌套规则仓
pnpm exec uilo-agents-md check --only agents --workspace --json

# 本地构建规则文档（默认命令；不要在 CI 中替代只读 check）
pnpm exec uilo-agents-md build
pnpm exec uilo-agents-md build --workspace
```

- 子仓独立安装后可通过 `uilo-agents-md build` 生成规则文档，并用 `uilo-agents-md check` 校验 `uilo.config.*` 的 `rules` 段、规则文档与组件结构；根仓 `pnpm test:rules` 会覆盖本包测试与规则链路。
- 修改构建或校验行为需同步补充本包测试与根仓规则测试。

## FAQ 与故障排查

**`check` 报规则文档缺失或不一致**：执行 `uilo-agents-md build` 重新生成；`check` 只读，不会替你写盘。

**`sources` 报未匹配文件**：显式源会校验非空；确认 `glob` / `exclude` 是仓库根相对路径、文件带 `.md` 且不在 `node_modules`、`.git`、`dist` 等跳过目录；只允许缺失的默认源使用 `optional` 语义。

**inline 与索引冲突**：同一 source 内 inline 命中后不进索引；跨 source 重复命中或与 `always` 冲突会报错，合并或移除其中一个源。

**正文超过 `rules.limit`**：生成说明、`always` 门禁与所有 inline 正文计入预算，默认 16384 字节，可在 `rules` 配置中调整 `limit`（UTF-8 字节）；超限时先精简 inline 源或改为索引源（`inline` 省略或 `false`），只在必读门禁保留入口文件，确有需要再调高 `rules.limit`。按需索引不计入预算，但仍随入口文档进入上下文。总大小/索引条目超限分别调整 `rules.totalLimit` / `rules.indexLimit`，规则出现状态/记录词时移入非规则文档或关闭 `rules.purity`。

**非规则文档/索引报错**：声明 `index` 的外置索引源必须配置 `desc` 与独立的 `index`，文档 frontmatter 必须有 `relatedRules` 且指向已存在规则 ID（`kind` 字段已移除）。修改源后运行 `uilo-agents-md build` 重建独立索引；只读 `check` 在内存计算并校验生成索引与源规则一致，不依赖被忽略索引文件。

**Claude Code 没读 `AGENTS.md`**：Claude Code 在同目录存在 `CLAUDE.md` 时优先读 `CLAUDE.md`；把 `outputs` 配成 `['AGENTS.md', 'CLAUDE.md']`，并确认生成物未被忽略到读取范围之外。

**monorepo 子仓没有更新**：子仓需要各自的 `uilo.config.*`；在根仓运行 `uilo-agents-md build --workspace`，校验用 `uilo-agents-md check --workspace`。

## 约定

- 规则正文遵循 Agent Skills 规范，扩展字段只能放入 `metadata`。
- 配置与规则源推荐使用仓库根相对路径；生成的 `AGENTS.md` / `CLAUDE.md` 为本地 gitignored 产物，输出绝对路径（必读门禁与索引基准目录），不写回规则源或配置。
- 输出文件仅由配置 `rules.outputs` 决定（`AGENTS.md` / `CLAUDE.md`），不要用脚本或手工复制替代构建。
- `sources` 通过是否声明 `index` 区分规则与外置索引非规则文档：非规则源必须有 `desc` + `index`、不能 `inline`/`custom`，文档通过 `relatedRules` 挂到规则索引条目下并生成独立按需索引；不按 Skill 类型特判，不复制、不安装、不分发 Skill。
- 跳过扫描目录 `node_modules`、`.git`、`dist`、`build`、`coverage`、`.vitepress`、`.turbo`、`.cache` 与 `templates`。

## 命令

### `uilo-agents-md`

Uilo AGENTS.md Builder 与校验 CLI

**用法**：`uilo-agents-md [command] [options]`

| 选项         | 类型    | 默认值  | 说明               |
| ------------ | ------- | ------- | ------------------ |
| `--root`     | string  | —       | 目标仓库或组件目录 |
| `--lang`     | string  | `en-US` | 输出语言           |
| `--json`     | boolean | —       | 结构化输出         |
| `--no-color` | boolean | —       | 禁用 ANSI 颜色     |

### `build`

按配置构建规则文档（AGENTS.md / CLAUDE.md，默认）

**用法**：`uilo-agents-md build [options]`

| 选项          | 类型    | 默认值 | 说明                                 |
| ------------- | ------- | ------ | ------------------------------------ |
| `--dry-run`   | boolean | —      | 只展示不写盘                         |
| `--workspace` | boolean | —      | 把工作区内的嵌套规则仓纳入构建或校验 |

### `check`

只读校验规则文档、规则与组件结构（CI 门禁）

**用法**：`uilo-agents-md check [options]`

| 选项           | 类型    | 默认值 | 说明                                                   |
| -------------- | ------- | ------ | ------------------------------------------------------ |
| `--only`       | string  | —      | 只运行指定 facet（逗号分隔）                           |
| `--skip`       | string  | —      | 跳过指定 facet（逗号分隔）                             |
| `--categories` | string  | —      | 组件分类目录列表（逗号分隔，仅 components facet 生效） |
| `--strict`     | boolean | —      | 把 warning 提升为失败                                  |
| `--workspace`  | boolean | —      | 把工作区内的嵌套规则仓纳入构建或校验                   |

<details>
<summary>API 参考（展开查看）</summary>

## API

### 函数

#### `parseFrontmatter`

```ts
parseFrontmatter(text: string): ParsedFrontmatter | null
```

解析 `---` frontmatter；缺失时返回 null。

| 参数   | 类型     | 默认值 | 说明 |
| ------ | -------- | ------ | ---- |
| `text` | `string` | —      | —    |

**返回值**：`ParsedFrontmatter | null`

#### `isRulesRepo`

```ts
isRulesRepo(root: string): boolean
```

判断目录是否为规则源仓库（`package.json` name 为 agent-rules）。

| 参数   | 类型     | 默认值 | 说明 |
| ------ | -------- | ------ | ---- |
| `root` | `string` | —      | —    |

**返回值**：`boolean`

#### `collectRuleSources`

```ts
collectRuleSources(root: string, config?: Partial<RulesConfigResult> | Record<string, unknown>, options?: CollectRulesOptions): CollectRuleSourcesResult
```

扫描配置的 sources；返回分组、内联块、条目、always 解析结果与错误。

| 参数       | 类型                                                    | 默认值 | 说明 |
| ---------- | ------------------------------------------------------- | ------ | ---- |
| `root`     | `string`                                                | —      | —    |
| `config?`  | `Partial<RulesConfigResult> \| Record<string, unknown>` | —      | —    |
| `options?` | `CollectRulesOptions`                                   | —      | —    |

**返回值**：`CollectRuleSourcesResult`

#### `collectRules`

```ts
collectRules(root: string, options?: CollectRulesOptions): CollectRulesResult
```

扫描配置的索引文档（不含 inline 源正文）。

| 参数       | 类型                  | 默认值 | 说明 |
| ---------- | --------------------- | ------ | ---- |
| `root`     | `string`              | —      | —    |
| `options?` | `CollectRulesOptions` | —      | —    |

**返回值**：`CollectRulesResult`

#### `readRulesConfig`

```ts
readRulesConfig(root: string): RulesConfigResult
```

按 `uilo.config.ts > .mjs > .js > .json` 读取并规范化 `rules` 段。

| 参数   | 类型     | 默认值 | 说明 |
| ------ | -------- | ------ | ---- |
| `root` | `string` | —      | —    |

**返回值**：`RulesConfigResult`

#### `validateRules`

```ts
validateRules(root: string): ValidateRulesResult
```

校验配置、sources、frontmatter、重复与正文体积。

| 参数   | 类型     | 默认值 | 说明 |
| ------ | -------- | ------ | ---- |
| `root` | `string` | —      | —    |

**返回值**：`ValidateRulesResult`

#### `composeAgents`

```ts
composeAgents(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>, options?: ComposeAgentsOptions): string
```

生成规则文档全文（必读门禁、inline 源正文与按需索引）。

| 参数       | 类型                                           | 默认值 | 说明 |
| ---------- | ---------------------------------------------- | ------ | ---- |
| `root`     | `string`                                       | —      | —    |
| `rules`    | `RuleEntry[]`                                  | —      | —    |
| `config`   | `RulesConfigResult \| Record<string, unknown>` | —      | —    |
| `options?` | `ComposeAgentsOptions`                         | —      | —    |

**返回值**：`string`

#### `composeAuxiliaryIndex`

```ts
composeAuxiliaryIndex(group: RuleSourceGroup): string
```

生成单个非规则索引文件内容。

| 参数    | 类型              | 默认值 | 说明 |
| ------- | ----------------- | ------ | ---- |
| `group` | `RuleSourceGroup` | —      | —    |

**返回值**：`string`

#### `composeAuxiliaryIndexes`

```ts
composeAuxiliaryIndexes(root: string, groups: RuleSourceGroup[]): AuxiliaryIndexFile[]
```

生成所有非规则索引文件（按配置顺序）。

| 参数     | 类型                | 默认值 | 说明 |
| -------- | ------------------- | ------ | ---- |
| `root`   | `string`            | —      | —    |
| `groups` | `RuleSourceGroup[]` | —      | —    |

**返回值**：`AuxiliaryIndexFile[]`

#### `ruleIndexEntryCount`

```ts
ruleIndexEntryCount(scan: {
  groups: RuleSourceGroup[];
  alwaysEntries?: RuleEntry[];
}): number
```

规则按需索引条目数（不含 always 与 inline）。

| 参数   | 类型                                                              | 默认值 | 说明 |
| ------ | ----------------------------------------------------------------- | ------ | ---- |
| `scan` | `{   groups: RuleSourceGroup[];   alwaysEntries?: RuleEntry[]; }` | —      | —    |

**返回值**：`number`

#### `ruleContentLimitErrors`

```ts
ruleContentLimitErrors(root: string, scan: CollectRuleSourcesResult, config: RulesConfigResult | Record<string, unknown>): string[]
```

校验规则正文、总大小、索引条目数与非规则 purity 标记。

| 参数     | 类型                                           | 默认值 | 说明 |
| -------- | ---------------------------------------------- | ------ | ---- |
| `root`   | `string`                                       | —      | —    |
| `scan`   | `CollectRuleSourcesResult`                     | —      | —    |
| `config` | `RulesConfigResult \| Record<string, unknown>` | —      | —    |

**返回值**：`string[]`

#### `agentsBodyBytes`

```ts
agentsBodyBytes(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>): number
```

计算规则文档不含按需索引时的字节数。

| 参数     | 类型                                           | 默认值 | 说明 |
| -------- | ---------------------------------------------- | ------ | ---- |
| `root`   | `string`                                       | —      | —    |
| `rules`  | `RuleEntry[]`                                  | —      | —    |
| `config` | `RulesConfigResult \| Record<string, unknown>` | —      | —    |

**返回值**：`number`

#### `ruleBodyLimitError`

```ts
ruleBodyLimitError(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>, inlineBlocks?: InlineSourceBlock[]): string | null
```

返回规则文档正文超限错误；未超限时返回 null。

| 参数            | 类型                                           | 默认值 | 说明 |
| --------------- | ---------------------------------------------- | ------ | ---- |
| `root`          | `string`                                       | —      | —    |
| `rules`         | `RuleEntry[]`                                  | —      | —    |
| `config`        | `RulesConfigResult \| Record<string, unknown>` | —      | —    |
| `inlineBlocks?` | `InlineSourceBlock[]`                          | —      | —    |

**返回值**：`string | null`

#### `ruleOutputFiles`

```ts
ruleOutputFiles(config: RulesConfigResult): RuleDocumentTarget[]
```

读取配置的规则文档输出目标；未配置时回退 `AGENTS.md`。

| 参数     | 类型                | 默认值 | 说明 |
| -------- | ------------------- | ------ | ---- |
| `config` | `RulesConfigResult` | —      | —    |

**返回值**：`RuleDocumentTarget[]`

#### `buildRuleDocuments`

```ts
buildRuleDocuments(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>, options?: BuildRuleDocumentsOptions): RuleDocumentChange[]
```

按配置构建规则文档（AGENTS.md / CLAUDE.md），原子写入变化文件。

| 参数       | 类型                                           | 默认值 | 说明 |
| ---------- | ---------------------------------------------- | ------ | ---- |
| `root`     | `string`                                       | —      | —    |
| `rules`    | `RuleEntry[]`                                  | —      | —    |
| `config`   | `RulesConfigResult \| Record<string, unknown>` | —      | —    |
| `options?` | `BuildRuleDocumentsOptions`                    | —      | —    |

**返回值**：`RuleDocumentChange[]`

#### `writeAgentsIndex`

```ts
writeAgentsIndex(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>, file?: string): string
```

原子写入 AGENTS.md 索引文件并返回目标路径。

| 参数     | 类型                                           | 默认值 | 说明 |
| -------- | ---------------------------------------------- | ------ | ---- |
| `root`   | `string`                                       | —      | —    |
| `rules`  | `RuleEntry[]`                                  | —      | —    |
| `config` | `RulesConfigResult \| Record<string, unknown>` | —      | —    |
| `file?`  | `string`                                       | —      | —    |

**返回值**：`string`

### 变量

| 变量                      | 类型                                                  | 值  | 说明                                   |
| ------------------------- | ----------------------------------------------------- | --- | -------------------------------------- |
| `RULE_THEME_NAMES`        | `readonly string[]`                                   | —   | 内置规则主题目录名。                   |
| `DEFAULT_RULE_LIMIT`      | `number`                                              | —   | 规则文档正文默认预算（16384 字节）。   |
| `DEFAULT_TOTAL_LIMIT`     | `number`                                              | —   | 默认规则文档总大小预算（32768 字节）。 |
| `DEFAULT_INDEX_LIMIT`     | `number`                                              | —   | 默认规则索引条目上限（120）。          |
| `RULE_SOURCE_KINDS`       | `readonly ['rule', 'reference', 'runbook', 'record']` | —   | 兼容保留的文档源类型常量。             |
| `DEFAULT_PURITY_PATTERNS` | `readonly [string, RegExp][]`                         | —   | 默认规则纯度检查模式。                 |
| `RULE_DOCUMENT_FILES`     | `readonly RuleDocumentTarget[]`                       | —   | 支持的规则文档文件名。                 |

### 类型定义

#### `FrontmatterMeta`

frontmatter 解析出的元数据。

| 字段             | 类型                     | 默认值 | 说明                                                                    |
| ---------------- | ------------------------ | ------ | ----------------------------------------------------------------------- |
| `name?`          | `string`                 | `—`    | Agent Skills 规范 name。                                                |
| `description?`   | `string`                 | `—`    | 触发说明。                                                              |
| `license?`       | `string`                 | `—`    | 许可证。                                                                |
| `compatibility?` | `string`                 | `—`    | 兼容性说明。                                                            |
| `metadata?`      | `Record<string, string>` | `—`    | 扩展元数据（仅字符串键值；relatedRules/updated/source/verify 放这里）。 |
| `allowed-tools?` | `string`                 | `—`    | 允许使用的工具列表。                                                    |

#### `ParsedFrontmatter`

frontmatter 解析结果。

| 字段   | 类型              | 默认值 | 说明                     |
| ------ | ----------------- | ------ | ------------------------ |
| `meta` | `FrontmatterMeta` | `—`    | 解析出的元数据。         |
| `body` | `string`          | `—`    | frontmatter 之后的正文。 |
| `hash` | `string`          | `—`    | 原文 SHA-256。           |

#### `RuleEntry`

文档条目摘要。

| 字段            | 类型       | 默认值 | 说明                                           |
| --------------- | ---------- | ------ | ---------------------------------------------- |
| `id`            | `string`   | `—`    | 文档 ID（glob 通配符匹配的部分，去掉 `.md`）。 |
| `name?`         | `string`   | `—`    | Agent Skills name。                            |
| `description?`  | `string`   | `—`    | 用途说明。                                     |
| `title`         | `string`   | `—`    | 文件标题。                                     |
| `path`          | `string`   | `—`    | 相对仓库根目录的路径。                         |
| `absPath`       | `string`   | `—`    | 文件绝对路径。                                 |
| `source`        | `string`   | `—`    | 所属 source 的 name。                          |
| `relatedRules?` | `string[]` | `—`    | 非规则文档关联的规则 ID。                      |
| `updated?`      | `string`   | `—`    | 非规则文档更新时间。                           |
| `docSource?`    | `string`   | `—`    | 记录文档来源。                                 |
| `verify?`       | `string`   | `—`    | 记录文档核验命令。                             |

#### `RuleSource`

文档源配置。

| 字段            | 类型                             | 默认值 | 说明                                                                                      |
| --------------- | -------------------------------- | ------ | ----------------------------------------------------------------------------------------- |
| `name`          | `string`                         | `—`    | 分组名，全局唯一。                                                                        |
| `desc?`         | `string`                         | `—`    | 可选的使用说明，省略时继承统一默认说明。                                                  |
| `glob`          | `string \| string[]`             | `—`    | 仓库内相对或绝对 glob；多个 glob 需共享同一基准目录。                                     |
| `exclude?`      | `string \| string[]`             | `—`    | 排除 glob。                                                                               |
| `inline?`       | `boolean \| string[]`            | `—`    | 是否内联命中文件：`true` 全部内联，`string[]` 为 glob / 路径 / 文档 ID 选择器。           |
| `custom?`       | `boolean \| { target?: string }` | `—`    | 项目定制源：`true` 默认 target `公共规则`，或 `{ target }` 指定规则源；与 `inline` 互斥。 |
| `relatedRules?` | `string[]`                       | `—`    | 自定义源统一关联的规则引用（规则 name 或 id）。                                           |
| `optional?`     | `boolean`                        | `—`    | 是否允许缺失（默认源内置使用 true；显式源默认 false 且未匹配报错）。                      |
| `index?`        | `string`                         | `—`    | 外置索引源生成的独立索引路径（仓库内 `.md` 相对路径；声明 index 即外置索引非规则文档）。  |

#### `NormalizedRuleSource`

规范化后的文档源配置。

| 字段            | 类型                  | 默认值 | 说明                               |
| --------------- | --------------------- | ------ | ---------------------------------- |
| `name`          | `string`              | `—`    | 分组名。                           |
| `desc?`         | `string`              | `—`    | 可选使用说明。                     |
| `glob`          | `string[]`            | `—`    | 规范化后的仓库相对 glob 列表。     |
| `exclude`       | `string[]`            | `—`    | 规范化后的排除 glob 列表。         |
| `inline`        | `boolean \| string[]` | `—`    | 内联配置：布尔值或选择器列表。     |
| `customTarget?` | `string`              | `—`    | 定制 target 名称（仅 custom 源）。 |
| `relatedRules?` | `string[]`            | `—`    | 自定义源统一关联的规则引用。       |
| `optional?`     | `boolean`             | `—`    | 是否为默认可选源。                 |
| `index?`        | `string`              | `—`    | 非规则源生成索引路径。             |

#### `RulesConfigResult`

`uilo.config.*` 的 `rules` 段读取结果。

| 字段                | 类型                       | 默认值 | 说明                                                                           |
| ------------------- | -------------------------- | ------ | ------------------------------------------------------------------------------ |
| `always`            | `string[]`                 | `—`    | 必读规则选择器（文档 ID 或仓库内路径）。                                       |
| `outputs`           | `RuleDocumentTarget[]`     | `—`    | 构建输出的规则文档；省略时默认 `['AGENTS.md']`。                               |
| `sources`           | `NormalizedRuleSource[]`   | `—`    | 规范化后的文档源；省略配置时使用内置默认源。                                   |
| `limit`             | `number`                   | `—`    | 规则文档正文预算（UTF-8 字节），默认 16384；按需索引不计入但仍随入口占上下文。 |
| `totalLimit`        | `number`                   | `—`    | 生成规则文档总大小预算（UTF-8 字节，含索引与非规则入口），默认 32768。         |
| `indexLimit`        | `number`                   | `—`    | 规则按需索引条目上限，默认 120。                                               |
| `purity`            | `boolean`                  | `—`    | 是否校验规则文档不含状态/记录性标记，默认 false。                              |
| `minimalBootstrap?` | `boolean`                  | `—`    | 最小引导保护，默认 true。                                                      |
| `locale?`           | `string \| null`           | `—`    | 当前规则语言声明。                                                             |
| `selectorAliases?`  | `Record<string, string[]>` | `—`    | 规范选择器到实际选择器的映射。                                                 |
| `pathAliases?`      | `Record<string, string[]>` | `—`    | 规范路径到实际路径的映射。                                                     |
| `error`             | `string \| null`           | `—`    | 配置加载或校验错误；成功为 null。                                              |

#### `InlineSourceFile`

内联源命中的文件。

| 字段      | 类型     | 默认值 | 说明                   |
| --------- | -------- | ------ | ---------------------- |
| `path`    | `string` | `—`    | 相对仓库根目录的路径。 |
| `absPath` | `string` | `—`    | 文件绝对路径。         |
| `content` | `string` | `—`    | 文件正文。             |

#### `InlineSourceBlock`

内联源结果块。

| 字段    | 类型                 | 默认值 | 说明                     |
| ------- | -------------------- | ------ | ------------------------ |
| `name`  | `string`             | `—`    | 分组名。                 |
| `desc?` | `string`             | `—`    | 可选使用说明。           |
| `files` | `InlineSourceFile[]` | `—`    | 命中文件（按路径排序）。 |

#### `RuleSourceGroup`

索引分组结果。

| 字段      | 类型          | 默认值 | 说明                         |
| --------- | ------------- | ------ | ---------------------------- |
| `name`    | `string`      | `—`    | 分组名。                     |
| `desc?`   | `string`      | `—`    | 可选使用说明。               |
| `baseDir` | `string`      | `—`    | 统一绝对基准目录。           |
| `entries` | `RuleEntry[]` | `—`    | 按 ID / 路径排序的文档条目。 |
| `index?`  | `string`      | `—`    | 非规则源生成索引路径。       |

#### `CollectRulesOptions`

收集文档源选项。

| 字段        | 类型      | 默认值 | 说明                               |
| ----------- | --------- | ------ | ---------------------------------- |
| `stateDir?` | `string`  | `—`    | 索引缓存目录，默认 `.kilo/state`。 |
| `useCache?` | `boolean` | `—`    | 是否读写索引缓存，默认 true。      |

#### `CollectRulesResult`

收集规则结果。

| 字段      | 类型                                                                                                                                                                    | 默认值 | 说明                      |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------------------- |
| `rules`   | `RuleEntry[]`                                                                                                                                                           | `—`    | 已解析的索引文档。        |
| `missing` | `string[]`                                                                                                                                                              | `—`    | 缺少 frontmatter 的文件。 |
| `stats`   | `{     /** 本次新解析文件数。 @en Files parsed in this run. */     parsedFiles: number;     /** 扫描文件总数。 @en Total files scanned. */     totalFiles: number;   }` | `—`    | 本次解析统计。            |

#### `CollectRuleSourcesResult`

收集文档源结果。

| 字段               | 类型                                                                                                                                                                    | 默认值 | 说明                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ----------------------------------------- |
| `config`           | `RulesConfigResult`                                                                                                                                                     | `—`    | 规范化配置。                              |
| `groups`           | `RuleSourceGroup[]`                                                                                                                                                     | `—`    | 索引分组（配置顺序）。                    |
| `auxiliaryGroups`  | `RuleSourceGroup[]`                                                                                                                                                     | `—`    | 非规则分组（配置顺序）。                  |
| `inlineBlocks`     | `InlineSourceBlock[]`                                                                                                                                                   | `—`    | 内联正文块（配置顺序）。                  |
| `entries`          | `RuleEntry[]`                                                                                                                                                           | `—`    | 全部索引文档（分组顺序）。                |
| `auxiliaryEntries` | `RuleEntry[]`                                                                                                                                                           | `—`    | 非规则文档条目（分组顺序）。              |
| `alwaysEntries`    | `RuleEntry[]`                                                                                                                                                           | `—`    | `always` 解析出的文档（配置顺序，去重）。 |
| `missing`          | `string[]`                                                                                                                                                              | `—`    | 缺少 frontmatter 的文件。                 |
| `errors`           | `string[]`                                                                                                                                                              | `—`    | 配置、glob、匹配与元数据错误。            |
| `stats`            | `{     /** 本次新解析文件数。 @en Files parsed in this run. */     parsedFiles: number;     /** 扫描文件总数。 @en Total files scanned. */     totalFiles: number;   }` | `—`    | 解析统计。                                |

#### `RuleDocumentTarget`

规则文档输出目标。

```ts
'AGENTS.md' | 'CLAUDE.md';
```

#### `BuildRuleDocumentsOptions`

规则文档构建选项。

| 字段      | 类型       | 默认值 | 说明                                         |
| --------- | ---------- | ------ | -------------------------------------------- |
| `dryRun?` | `boolean`  | `—`    | 只计算变化，不写盘。                         |
| `files?`  | `string[]` | `—`    | 覆盖构建文件列表；省略时使用配置的 outputs。 |

#### `RuleDocumentChange`

单个规则文档构建结果。

| 字段     | 类型                                                                                                                  | 默认值 | 说明                   |
| -------- | --------------------------------------------------------------------------------------------------------------------- | ------ | ---------------------- |
| `code`   | `\| 'agents/generated'     \| 'agents/updated'     \| 'agents/auxiliary-generated'     \| 'agents/auxiliary-updated'` | `—`    | 诊断代码。             |
| `path`   | `string`                                                                                                              | `—`    | 相对仓库根目录的路径。 |
| `action` | `'write' \| 'update'`                                                                                                 | `—`    | 写入动作。             |

#### `ValidateRulesResult`

校验规则结果。

| 字段     | 类型          | 默认值 | 说明           |
| -------- | ------------- | ------ | -------------- |
| `errors` | `string[]`    | `—`    | 校验错误列表。 |
| `rules`  | `RuleEntry[]` | `—`    | 已收集文档。   |

#### `ComposeAgentsOptions`

生成规则文档选项。

| 字段         | 类型      | 默认值 | 说明                          |
| ------------ | --------- | ------ | ----------------------------- |
| `withIndex?` | `boolean` | `—`    | 是否包含按需索引，默认 true。 |

#### `AuxiliaryIndexFile`

生成的独立索引文件。

| 字段      | 类型              | 默认值 | 说明               |
| --------- | ----------------- | ------ | ------------------ |
| `group`   | `RuleSourceGroup` | `—`    | 对应的非规则分组。 |
| `path`    | `string`          | `—`    | 仓库内相对路径。   |
| `absPath` | `string`          | `—`    | 绝对路径。         |
| `content` | `string`          | `—`    | 生成内容。         |

</details>
