# Rules CLI @uilo/cli-rules

English | [简体中文](https://github.com/UiloOrg/cli-rules/blob/main/README.zh-CN.md)

> Auto-generated. Edit `content/zh-CN.md` in this package, then run `pnpm docs:gen`.

Validates rule files, component structure, i18n and rule indexes, and syncs sub-repository rules.

**When to use**：Use before commits or in CI to check conventions and sync rule indexes.

- Category: CLI
- Since: 0.2.0
- Repository: [UiloOrg/cli-rules](https://github.com/UiloOrg/cli-rules)
- Documentation: [uiloorg.github.io/cli/cli/cli-rules](https://uiloorg.github.io/cli/cli/cli-rules)

## Install

```bash
pnpm add @uilo/cli-rules
```

## Commands

### `uilo-rules`

Uilo rules and component structure CLI

**Usage**: `uilo-rules [options]`

| Options            | Type    | Default | Description                 |
| ------------------ | ------- | ------- | --------------------------- |
| `-r, --root`       | string  | —       | Repository root             |
| `-c, --component`  | string  | —       | Component package directory |
| `-C, --components` | string  | —       | Comma separated categories  |
| `-s, --state`      | string  | —       | State directory             |
| `-N, --no-local`   | boolean | —       | Exclude local rules         |
| `-l, --lang`       | string  | —       | Output language             |
| `-j, --json`       | boolean | —       | Structured output           |

### `index`

Generate or check the rules index

**Usage**: `uilo-rules index [options]`

**Aliases**: `i`

| Options       | Type    | Default | Description     |
| ------------- | ------- | ------- | --------------- |
| `-w, --write` | boolean | —       | Write the index |
| `-c, --check` | boolean | —       | Check mode      |
| `-f, --file`  | string  | —       | Index file path |

### `validate`

Validate rule files

**Usage**: `uilo-rules validate`

**Aliases**: `v`

### `check`

Run the default rules and component checks

**Usage**: `uilo-rules check`

**Aliases**: `c`

### `agents`

Sync or check sub-repository rules indexes

**Usage**: `uilo-rules agents [options]`

**Aliases**: `a`

| Options         | Type    | Default | Description                  |
| --------------- | ------- | ------- | ---------------------------- |
| `-w, --write`   | boolean | —       | Write the index              |
| `-c, --check`   | boolean | —       | Check mode                   |
| `-n, --dry-run` | boolean | —       | Show actions without writing |
| `-s, --strict`  | boolean | —       | Strict mode                  |
| `-e, --lenient` | boolean | —       | Lenient mode                 |

### `check-rules`

Check rule files

**Usage**: `uilo-rules check-rules`

**Aliases**: `cr`

### `check-i18n`

Check i18n configuration

**Usage**: `uilo-rules check-i18n`

**Aliases**: `ci`

### `check-sub-components`

Check the composite component list

**Usage**: `uilo-rules check-sub-components`

**Aliases**: `cs`

## API

### Functions

#### `parseFrontmatter`

```ts
parseFrontmatter(text: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `text`    | `unknown` | —       | —           |

**Returns**：`void`

#### `isRulesRepo`

```ts
isRulesRepo(root: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `root`    | `unknown` | —       | —           |

**Returns**：`void`

#### `collectRules`

```ts
collectRules(root: unknown, options?: unknown)
```

| Parameter  | Type      | Default | Description |
| ---------- | --------- | ------- | ----------- |
| `root`     | `unknown` | —       | —           |
| `options?` | `unknown` | `{}`    | —           |

**Returns**：`void`

#### `readRulesConfig`

```ts
readRulesConfig(root: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `root`    | `unknown` | —       | —           |

**Returns**：`void`

#### `readResidentBody`

```ts
readResidentBody(root: unknown, rule: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `root`    | `unknown` | —       | —           |
| `rule`    | `unknown` | —       | —           |

**Returns**：`void`

#### `buildResidentSection`

```ts
buildResidentSection(root: unknown, rules: unknown, config: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `root`    | `unknown` | —       | —           |
| `rules`   | `unknown` | —       | —           |
| `config`  | `unknown` | —       | —           |

**Returns**：`void`

#### `alwaysIds`

```ts
alwaysIds(config: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `config`  | `unknown` | —       | —           |

**Returns**：`void`

#### `validateRules`

```ts
validateRules(root: unknown, { stateDir, includeLocal = true }?: unknown)
```

| Parameter                            | Type      | Default | Description |
| ------------------------------------ | --------- | ------- | ----------- |
| `root`                               | `unknown` | —       | —           |
| `{ stateDir, includeLocal = true }?` | `unknown` | `{}`    | —           |

**Returns**：`void`

#### `readOptional`

```ts
readOptional(file: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `file`    | `unknown` | —       | —           |

**Returns**：`void`

#### `buildGateSection`

```ts
buildGateSection(rules: unknown, config: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `rules`   | `unknown` | —       | —           |
| `config`  | `unknown` | —       | —           |

**Returns**：`void`

#### `buildIndexSection`

```ts
buildIndexSection(rules: unknown, config: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `rules`   | `unknown` | —       | —           |
| `config`  | `unknown` | —       | —           |

**Returns**：`void`

#### `composeAgents`

```ts
composeAgents(root: unknown, rules: unknown, config: unknown, { withIndex = true }?: unknown)
```

| Parameter               | Type      | Default | Description |
| ----------------------- | --------- | ------- | ----------- |
| `root`                  | `unknown` | —       | —           |
| `rules`                 | `unknown` | —       | —           |
| `config`                | `unknown` | —       | —           |
| `{ withIndex = true }?` | `unknown` | `{}`    | —           |

**Returns**：`void`

#### `agentsBodyBytes`

```ts
agentsBodyBytes(root: unknown, rules: unknown, config: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `root`    | `unknown` | —       | —           |
| `rules`   | `unknown` | —       | —           |
| `config`  | `unknown` | —       | —           |

**Returns**：`void`

#### `writeAgentsIndex`

```ts
writeAgentsIndex(root: unknown, rules: unknown, config: unknown, file: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `root`    | `unknown` | —       | —           |
| `rules`   | `unknown` | —       | —           |
| `config`  | `unknown` | —       | —           |
| `file`    | `unknown` | —       | —           |

**Returns**：`void`

#### `runRulesCommand`

```ts
runRulesCommand(command: unknown, argv: unknown, root: unknown)
```

| Parameter | Type      | Default | Description |
| --------- | --------- | ------- | ----------- |
| `command` | `unknown` | —       | —           |
| `argv`    | `unknown` | —       | —           |
| `root`    | `unknown` | —       | —           |

**Returns**：`void`

### Variables

| Variable           | Type    | Value | Description |
| ------------------ | ------- | ----- | ----------- |
| `RULE_THEME_NAMES` | `array` | —     | —           |
