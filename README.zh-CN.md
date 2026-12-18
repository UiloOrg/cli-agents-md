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

**用法**：`uilo-rules [options]`

| 选项               | 类型    | 默认值 | 说明                 |
| ------------------ | ------- | ------ | -------------------- |
| `-r, --root`       | string  | —      | 仓库根目录           |
| `-c, --component`  | string  | —      | 组件包目录           |
| `-C, --components` | string  | —      | 分类列表（逗号分隔） |
| `-s, --state`      | string  | —      | 状态目录             |
| `-N, --no-local`   | boolean | —      | 排除本地规则         |
| `-l, --lang`       | string  | —      | 输出语言             |
| `-j, --json`       | boolean | —      | 结构化输出           |

### `index`

生成或检查规则索引

**用法**：`uilo-rules index [options]`

**简称**：`i`

| 选项          | 类型    | 默认值 | 说明         |
| ------------- | ------- | ------ | ------------ |
| `-w, --write` | boolean | —      | 写入索引     |
| `-c, --check` | boolean | —      | 检查模式     |
| `-f, --file`  | string  | —      | 索引文件路径 |

### `validate`

校验规则文件

**用法**：`uilo-rules validate`

**简称**：`v`

### `check`

默认规则与组件检查

**用法**：`uilo-rules check`

**简称**：`c`

### `agents`

同步或校验子库规则索引

**用法**：`uilo-rules agents [options]`

**简称**：`a`

| 选项            | 类型    | 默认值 | 说明         |
| --------------- | ------- | ------ | ------------ |
| `-w, --write`   | boolean | —      | 写入索引     |
| `-c, --check`   | boolean | —      | 检查模式     |
| `-n, --dry-run` | boolean | —      | 只展示不写盘 |
| `-s, --strict`  | boolean | —      | 严格模式     |
| `-e, --lenient` | boolean | —      | 宽松模式     |

### `check-rules`

检查规则文件

**用法**：`uilo-rules check-rules`

**简称**：`cr`

### `check-i18n`

检查国际化配置

**用法**：`uilo-rules check-i18n`

**简称**：`ci`

### `check-sub-components`

检查复合组件清单

**用法**：`uilo-rules check-sub-components`

**简称**：`cs`

## API

### 函数

#### `parseFrontmatter`

```ts
parseFrontmatter(text: unknown)
```

| 参数   | 类型      | 默认值 | 说明 |
| ------ | --------- | ------ | ---- |
| `text` | `unknown` | —      | —    |

**返回值**：`void`

#### `isRulesRepo`

```ts
isRulesRepo(root: unknown)
```

| 参数   | 类型      | 默认值 | 说明 |
| ------ | --------- | ------ | ---- |
| `root` | `unknown` | —      | —    |

**返回值**：`void`

#### `collectRules`

```ts
collectRules(root: unknown, options?: unknown)
```

| 参数       | 类型      | 默认值 | 说明 |
| ---------- | --------- | ------ | ---- |
| `root`     | `unknown` | —      | —    |
| `options?` | `unknown` | `{}`   | —    |

**返回值**：`void`

#### `readRulesConfig`

```ts
readRulesConfig(root: unknown)
```

| 参数   | 类型      | 默认值 | 说明 |
| ------ | --------- | ------ | ---- |
| `root` | `unknown` | —      | —    |

**返回值**：`void`

#### `readResidentBody`

```ts
readResidentBody(root: unknown, rule: unknown)
```

| 参数   | 类型      | 默认值 | 说明 |
| ------ | --------- | ------ | ---- |
| `root` | `unknown` | —      | —    |
| `rule` | `unknown` | —      | —    |

**返回值**：`void`

#### `buildResidentSection`

```ts
buildResidentSection(root: unknown, rules: unknown, config: unknown)
```

| 参数     | 类型      | 默认值 | 说明 |
| -------- | --------- | ------ | ---- |
| `root`   | `unknown` | —      | —    |
| `rules`  | `unknown` | —      | —    |
| `config` | `unknown` | —      | —    |

**返回值**：`void`

#### `alwaysIds`

```ts
alwaysIds(config: unknown)
```

| 参数     | 类型      | 默认值 | 说明 |
| -------- | --------- | ------ | ---- |
| `config` | `unknown` | —      | —    |

**返回值**：`void`

#### `validateRules`

```ts
validateRules(root: unknown, { stateDir, includeLocal = true }?: unknown)
```

| 参数                                 | 类型      | 默认值 | 说明 |
| ------------------------------------ | --------- | ------ | ---- |
| `root`                               | `unknown` | —      | —    |
| `{ stateDir, includeLocal = true }?` | `unknown` | `{}`   | —    |

**返回值**：`void`

#### `readOptional`

```ts
readOptional(file: unknown)
```

| 参数   | 类型      | 默认值 | 说明 |
| ------ | --------- | ------ | ---- |
| `file` | `unknown` | —      | —    |

**返回值**：`void`

#### `buildGateSection`

```ts
buildGateSection(rules: unknown, config: unknown)
```

| 参数     | 类型      | 默认值 | 说明 |
| -------- | --------- | ------ | ---- |
| `rules`  | `unknown` | —      | —    |
| `config` | `unknown` | —      | —    |

**返回值**：`void`

#### `buildIndexSection`

```ts
buildIndexSection(rules: unknown, config: unknown)
```

| 参数     | 类型      | 默认值 | 说明 |
| -------- | --------- | ------ | ---- |
| `rules`  | `unknown` | —      | —    |
| `config` | `unknown` | —      | —    |

**返回值**：`void`

#### `composeAgents`

```ts
composeAgents(root: unknown, rules: unknown, config: unknown, { withIndex = true }?: unknown)
```

| 参数                    | 类型      | 默认值 | 说明 |
| ----------------------- | --------- | ------ | ---- |
| `root`                  | `unknown` | —      | —    |
| `rules`                 | `unknown` | —      | —    |
| `config`                | `unknown` | —      | —    |
| `{ withIndex = true }?` | `unknown` | `{}`   | —    |

**返回值**：`void`

#### `agentsBodyBytes`

```ts
agentsBodyBytes(root: unknown, rules: unknown, config: unknown)
```

| 参数     | 类型      | 默认值 | 说明 |
| -------- | --------- | ------ | ---- |
| `root`   | `unknown` | —      | —    |
| `rules`  | `unknown` | —      | —    |
| `config` | `unknown` | —      | —    |

**返回值**：`void`

#### `writeAgentsIndex`

```ts
writeAgentsIndex(root: unknown, rules: unknown, config: unknown, file: unknown)
```

| 参数     | 类型      | 默认值 | 说明 |
| -------- | --------- | ------ | ---- |
| `root`   | `unknown` | —      | —    |
| `rules`  | `unknown` | —      | —    |
| `config` | `unknown` | —      | —    |
| `file`   | `unknown` | —      | —    |

**返回值**：`void`

#### `runRulesCommand`

```ts
runRulesCommand(command: unknown, argv: unknown, root: unknown)
```

| 参数      | 类型      | 默认值 | 说明 |
| --------- | --------- | ------ | ---- |
| `command` | `unknown` | —      | —    |
| `argv`    | `unknown` | —      | —    |
| `root`    | `unknown` | —      | —    |

**返回值**：`void`

### 变量

| 变量               | 类型    | 值  | 说明 |
| ------------------ | ------- | --- | ---- |
| `RULE_THEME_NAMES` | `array` | —   | —    |
