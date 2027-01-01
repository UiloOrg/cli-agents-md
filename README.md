# AGENTS.md Builder @uilo/cli-agents-md

English | [简体中文](https://github.com/UiloOrg/cli-agents-md/blob/main/README.zh-CN.md)

Builds AGENTS.md / CLAUDE.md rule documents from configured document sources (inline bodies, required-reading gate, rule on-demand index, subordinate pointers for non-rule documents and separate generated indexes) and provides rule and component structure checks.

**When to use**: Use to build rule documents, adopt public rule themes or onboard an existing project, manage reference/runbook/record documents by layer, index existing Skill or document directories, sync sub-repository indexes, or check conventions before commits or in CI.

- Category: CLI
- Repository: [UiloOrg/cli-agents-md](https://github.com/UiloOrg/cli-agents-md)
- Documentation: [uiloorg.github.io/cli/cli/cli-agents-md](https://uiloorg.github.io/cli/cli/cli-agents-md)

## Install

```bash
pnpm add @uilo/cli-agents-md
```

The default command is `build`: `uilo-agents-md` without a subcommand equals `uilo-agents-md build`. `check` runs validation only when invoked explicitly and never modifies generated files.

## When rules start to accumulate

Rules grow with a project. A few conventions fit in `AGENTS.md` at first. As workflows, checklists, Skills, and domain notes accumulate, the entry document keeps growing; every task starts with material unrelated to the current goal, and the constraints that matter are easier to lose.

Moving those files into `docs/` shortens the entry but creates another gap: the agent no longer knows what exists, when to read it, or where its base directory is. Rules that were moved out often stop being found.

`uilo-agents-md` keeps three kinds of information in the entry: always-on constraints, a must-read gate, and an on-demand index with descriptions. Nothing is deleted; content moves from “loaded every time” to “findable and read when relevant.”

The entry body budget defaults to 16384 bytes and can be changed with `rules.limit`. It covers the build note, the required-reading gate, and inline bodies; the on-demand index is excluded, but it still enters context with the entry document, so entry count and `description` length still need to stay in check.

## When to use

- Expose repository Markdown (rules, Skills, notes) to coding agents on demand, and build / check `AGENTS.md` and `CLAUDE.md`.
- Sync nested rule repositories in a monorepo and validate rule documents and component structure before commits or in CI.
- **Not for** distributing rules into tool-native directories (`.cursor/rules`, `.claude/skills`, etc.), managing MCP/commands/hooks, or import/convert; rulesync, Ruler and similar tools handle that distribution. This tool complements them: collect documents into one source and generate standard entry documents first, then hand off to a distributor or use them directly.

## Core advantages

- **Layered document sources**: `rules.sources` scans rules and non-rule documents together; `name` groups, `desc?` guides agent usage, `glob` / `exclude?` define scope, `inline?` chooses inlining, `custom?` marks a project customization layer, and `index?` declares a separate generated index and marks an external-index non-rule document; non-rule documents distinguish shared and `*.local` machine-local layers; Skills are not special-cased.
- **Zero config works out of the box**: omitting `sources` uses built-in defaults (project note, public rules, project customization, private rules, project rules, project rule customization, local note, local rules, plus shared/local non-rule sources); defaults may be absent without failing, and local files appear automatically when present.
- **On-demand reading saves context**: document IDs use wildcard segments of `glob`; each group declares its absolute base directory once and entries keep only `id — description`; the index does not count toward the `rules.limit` body budget (default 16KB); generated non-rule indexes are on-demand too.
- **Non-rule documents are subordinate to rules**: external-index sources (declaring `index`) stay out of the rule index; each document declares `relatedRules` (existing rule IDs), and the builder adds an aggregated pointer under matching rule index entries (`↳ Reference/runbook/record: <index path> (N related)`); no top-level document catalog is generated; missing/dangling relations fail.
- **Portable config with absolute outputs**: config and rule sources prefer repository-relative paths; gitignored `AGENTS.md` / `CLAUDE.md` contain absolute paths without writing machine paths back into sources or config.
- **Three read levels**: `always` builds the top required-reading gate; `inline` (`true` or selector array) emits bodies; the rest enter the on-demand index.
- **Preflight validation and reproducibility**: config, scan, frontmatter, duplicates/conflicts, base directories, escapes, unmatched sources and body budget fail during `build` preflight and `check`; writes are atomic and idempotent, and `check` is read-only.

## Read levels and context behavior

The three levels differ not only in generation but also in when documents enter agent context and how long they survive:

| Level                       | Generated location                                                                      | How it enters context                                                                 | Compression and retention                                                             | Best for                                                                   |
| --------------------------- | --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| Inline (`inline`)           | Written directly into `AGENTS.md` / `CLAUDE.md` body                                    | Enters the system prompt / high-priority context with the entry rule document         | **Highest priority**; most agents do not drop it during normal context compression    | Short always-on rules, project notes and critical red lines                |
| Required reading (`always`) | Top required-reading gate + absolute file paths                                         | The agent reads files with ordinary file tools, so the content enters as tool results | Subject to context compression and may be summarized or trimmed in long sessions      | Rule systems and workflows required before actions but not always resident |
| On demand (index)           | Grouped index `id — description` + absolute base directory                              | Read only after the agent judges relevance from `description`                         | Not read when unmatched; matched content enters as tool results and may be compressed | Large component, domain and reference document sets                        |
| Non-rule docs (`index`)     | Aggregated pointer under matching rule entries; separate generated index read on demand | After a related rule matches, read the generated index on demand, then the document   | Same on-demand behavior; index carries related rules, updated and verify metadata     | Current implementation/API references, runbooks, status records            |

Use `inline` for the most critical constraints that must stay active; use `always` for rules the agent should read proactively but need not keep resident; keep large or task-filtered documents indexed and read on demand. The `rules.limit` body budget covers inline bodies, the required-reading gate and the build note; it excludes the on-demand index. External-index non-rule documents stay out of the rule index and never outrank it; they are subordinate references under their related rule entries pointing to separate generated indexes.

## On-demand reading boundaries and vector search

On-demand reading is progressive disclosure through a discoverable entry and agent-driven reads, not automatic semantic retrieval. It depends on clear `description` values, stable base directories and the agent following the entry instructions. Matching content still consumes context, no rule is guaranteed to be read, and it cannot replace always-on red lines.

Compared with vector search: `uilo-agents-md` does not build a vector store or retrieve chunks by similarity. It writes “what exists, which base directory each group reads from, and what each document is for” into a static, reviewable entry that the agent uses to open complete files. Reading whole documents preserves ordering, hierarchy and surrounding constraints.

For repository rules and workflows with a manageable size and exact requirements, this deterministic index is more predictable and needs no extra service. Vector search is better suited to large, unstructured collections that cannot be enumerated and queries with fuzzy intent; it does not guarantee that critical red lines are recalled, so it should not replace `inline` or `always` gates. Both can coexist: `uilo-agents-md` organizes the rule entry, and a separate tool handles retrieval over large corpora.

## Design rationale

- **One model**: every document shares the same `sources` scan, frontmatter, ID, index and validation pipeline; declaring `index` decides whether a source is a rule source or an external-index non-rule source, with no separate branches for Skills or notes.
- **Defaults work out of the box; explicit config is complete**: omitting `sources` uses defaults; explicit `sources` takes full control with no implicit merge; customize defaults through `composeConfig(defaultRules, ...)` plus `ops` / `customize`.
- **Predictable context budget**: IDs keep only wildcard path segments and each group writes its base directory once; required-reading and inline bodies stay within `rules.limit` (default 16KB) while large documents remain indexed.
- **Stable standard outputs**: only `AGENTS.md` / `CLAUDE.md` are generated instead of tracking private tool formats; compose with rulesync / Ruler when native distribution is needed.
- **Fail early and stay idempotent**: config and scan problems fail before writing; `build` writes atomically with no changes on repeat runs, and `check` changes nothing.

## Quick start

```bash
pnpm add -D @uilo/cli-agents-md @uilo/config

# Build rule documents from config (default command; build may be omitted)
pnpm exec uilo-agents-md

# Build nested rule repositories in a monorepo
pnpm exec uilo-agents-md build --workspace

# Explicit read-only check (CI gate)
pnpm exec uilo-agents-md check
```

## Adopting public rule themes (recommended)

This package builds and validates whatever you configure; it does not bundle rule bodies. Mount only the public rule themes that match the project instead of mounting everything:

| Project traits                                         | Recommended themes                                                                                                                         |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Every repository                                       | `core`: architecture and repository boundaries, code and function conventions, versioning and compatibility, configuration and rule system |
| Unit, integration or E2E tests and CI gates            | `testing`: test framework, environment and discipline, coverage, pre-release checklist                                                     |
| Browser frontend, pages or component library           | `frontend`: styles, components, docs and examples, i18n, pages, overlays, mobile, states and skeletons                                     |
| npm package, app version or deployment releases        | `release`: publishing and updates, operations and release                                                                                  |
| Monorepo, multiple sub-repositories or parallel agents | `workspace`: batch operations and sub-agent collaboration                                                                                  |

Mount only the themes you need (one language version per workspace; mounting multiple language sets duplicates document IDs / `name` values and fails validation):

```bash
git submodule add git@github.com:UiloOrg/agent-rules-core.git docs/agents/core
git submodule add git@github.com:UiloOrg/agent-rules-testing.git docs/agents/testing
git submodule add git@github.com:UiloOrg/agent-rules-frontend.git docs/agents/frontend
git submodule add git@github.com:UiloOrg/agent-rules-release.git docs/agents/release
git submodule add git@github.com:UiloOrg/agent-rules-workspace.git docs/agents/workspace
git submodule update --init --recursive
```

Use the matching language repositories for your locale; Chinese repositories use the `-zh` suffix (for example `agent-rules-core-zh`). When `docs/agents` is empty you may instead mount the public parent repository `UiloOrg/agent-rules`, but never mount more than one language version in the same workspace.

For existing projects that already contain hand-written `AGENTS.md` / `CLAUDE.md` or rules under `docs/agents`, move repository-specific content to the project layer first, then mount the public themes. See the [existing-project onboarding guide](https://uiloorg.github.io/cli/guide/agents-md/existing-project) for the full migration steps.

## Minimal project

Default document sources use this layout:

```text
project/
├── package.json
├── uilo.config.ts
├── AGENTS.project.md            # default inline source: emitted verbatim
├── AGENTS.local.md              # optional default inline source (local only)
├── AGENTS.md                    # generated by uilo-agents-md build (default output)
├── CLAUDE.md                    # optional: generated when outputs includes it
├── docs/agents/
│   └── core/rules.md
├── docs/agents.custom/          # optional: project overrides sharing public IDs
│   ├── core/rules.md
│   └── private/                 # optional: complete private rules without a public base
├── docs/agents.project/         # optional: project-specific rules
├── docs/agents.project.custom/  # optional: project-rule overrides (target = Project Rules)
├── docs/agents.local/           # optional: machine-local rules
├── docs/reference/              # optional: shared references (generates docs/reference/index.md)
├── docs/runbooks/               # optional: shared runbooks (generates docs/runbooks/index.md)
├── docs/records/                # optional: shared records (generates docs/records/index.md)
├── docs/reference.local/        # optional: machine-local references (not committed; index in dir)
├── docs/runbooks.local/         # optional: machine-local runbooks (not committed; index in dir)
└── docs/records.local/          # optional: machine-local records (not committed; index in dir)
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
description: Rule system guide to read before any operation.
---

# Rule System

Body content.
```

Put project-specific diffs in `AGENTS.project.md`; shared cross-project overrides go in `docs/agents.custom/` (same IDs as public rules), and complete non-public rules go in `docs/agents.custom/private/`. `AGENTS.local.md` and `docs/agents.local/` hold machine-local content that is not committed. Do not hand-edit generated rule documents.

## Rules configuration

The `rules` section is read from the first existing file in the repository root by `uilo.config.ts` > `uilo.config.mjs` > `uilo.config.js` > `uilo.config.json` order, without searching parent directories; missing all files means empty config:

| Field             | Description                                                                                                                                                                                                                             |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `always`          | Required-reading selectors: document ID, repository-relative path or repository-contained absolute path; rendered as the gate with absolute paths and excluded from the index; duplicate IDs match all; unmatched selectors are skipped |
| `outputs`         | Rule documents to build, only `AGENTS.md` / `CLAUDE.md`; defaults to `['AGENTS.md']`; invalid, empty or duplicate values fail validation                                                                                                |
| `sources`         | Document sources: `{ name, desc?, glob, exclude?, inline?, custom?, optional?, index?, relatedRules? }[]`; built-in defaults are used when omitted                                                                                      |
| `limit`           | Rule entry body budget in UTF-8 bytes (positive integer); defaults to `16384`; counts the build note, required-reading gate and inline bodies only                                                                                      |
| `totalLimit`      | Total generated rule document budget in UTF-8 bytes (positive integer, includes indices and related pointers); defaults to `32768`                                                                                                      |
| `indexLimit`      | Max rule on-demand index entries (positive integer); defaults to `120`                                                                                                                                                                  |
| `purity`          | Whether to reject status/record markers in rule documents (current implementation, pending, TODO, not connected, dates, last updated, etc.); boolean, defaults to `false`                                                               |
| `locale`          | Optional current rule locale declaration (e.g. `zh-CN` / `en-US`); declarative only, never scans other locale directories implicitly                                                                                                    |
| `selectorAliases` | Map from canonical selectors (ID / `.md` path / glob) to actual selectors in the current locale; values may be strings or string arrays (one-to-many)                                                                                   |
| `pathAliases`     | Map from canonical repository paths to actual paths in the current locale; applies to `always` / `inline`, source `glob` / `exclude` / `index` and `relatedRules`                                                                       |
| `error`           | Config load/validation error in the read result; null on success                                                                                                                                                                        |

The rule document body budget defaults to 16384 bytes and can be changed with `rules.limit`; `build` preflight and `check --only rules` fail when exceeded and report per-inline-source bytes. The on-demand index does not count toward the body budget, but it still enters context with the entry document; `rules.totalLimit` (default 32KB) bounds total generated bytes, `rules.indexLimit` (default 120) bounds rule index entries, and `rules.purity: true` rejects status/record markers in rule documents.

```ts
rules: defineRulesConfig({
  // Optional: entry body budget in UTF-8 bytes; defaults to 16384 and excludes the index
  limit: 24 * 1024,
  always: ['core/rules'],
});
```

### Document sources `rules.sources`

`sources` uses whether `index` is declared to separate rule sources from external-index non-rule sources; every source is still scanned by glob. Non-rule documents stay out of the rule index, attach to matching rule index entries via `relatedRules`, and get a separate on-demand generated index:

```ts
import { defineRulesConfig } from '@uilo/config/rules';

rules: defineRulesConfig({
  always: ['core/rules', 'docs/agents/core/code-style.md'],
  outputs: ['AGENTS.md', 'CLAUDE.md'],
  sources: [
    { name: 'Project Notes', glob: 'AGENTS.project.md', inline: true },
    {
      name: 'Public Rules',
      desc: 'Read the matching `.md` file under the base directory after judging relevance from its description.',
      glob: 'docs/agents/**/*.md',
      exclude: ['**/README.md', '**/AGENTS.md'],
    },
    {
      name: 'Project Rules',
      glob: 'docs/agents.project/**/*.md',
      exclude: ['**/README.md', '**/AGENTS.md'],
    },
    {
      name: 'Project Skills',
      desc: 'Read the matching `<id>/SKILL.md` and its directory resources after judging relevance from the description; skip when unmatched.',
      glob: 'skills/*/SKILL.md',
      exclude: ['skills/archive/**'],
    },
    {
      name: 'Project References',
      desc: 'Use when checking architecture, APIs, inventories or current implementation (not rules).',
      glob: 'docs/reference/**/*.md',
      index: 'docs/reference/index.md',
      optional: true,
    },
    {
      name: 'Project Records',
      desc: 'Use only for progress, readiness, gaps or current status (not rules).',
      glob: 'docs/records/**/*.md',
      index: 'docs/records/index.md',
      optional: true,
    },
  ],
});
```

- `name` is required and globally unique; it is the index group heading.
- `desc` is optional: when omitted the group inherits the shared default guidance (judge relevance by description, then read the matching file under the base directory); set it only when usage differs (for example Skills); non-rule sources require `desc` as the trigger.
- Declaring `index` makes an external-index non-rule source: it requires `desc` and a repo-relative `.md` `index` path (no globs or `..`), does not support `inline` / `custom`, never enters the rule index, never participates in `always` and cannot be a `custom` target; the `kind` field has been removed.
- Non-rule documents distinguish shared and machine-local scope: cross-device implementations, APIs, runbooks and status belong under `docs/reference|runbooks|records` and are committed; device paths, accounts, environment differences and local state belong under `docs/reference.local|runbooks.local|records.local`, are not committed and should be ignored locally; shared documents must not contain machine-specific details.
- Non-rule documents follow Agent Skills frontmatter and declare at least one existing rule ID through `metadata.relatedRules` (or source-level `relatedRules`; otherwise build fails); `metadata.updated`, `metadata.source` and `metadata.verify` are optional for records and verification.
- Non-rule documents appear only as aggregated pointers under matching rule index entries (`↳ Reference/runbook/record: <index path> (N related)`, counted per rule), never as a top-level document catalog; the generated index contains related rules, updated/source/verify metadata; `build` writes it, while read-only `check` computes and verifies it against the sources in memory without requiring or writing ignored index files; every configured `index` path is automatically excluded from scanning, and generated indexes are not hand-written or committed.
- `glob` is required (non-empty string or string array); `exclude` is optional (string or string array); `*`, `**`, `?` and `{a,b}` are supported.
- `glob` / `exclude` accept repository-relative or repository-contained absolute patterns; `~`, `..` and escaping the repository root are rejected; absolute patterns escaping the root fail.
- Sources that produce indexed documents (`inline !== true`) must contain a wildcard, and multiple globs in one source must share one absolute base directory (the static prefix before the first wildcard); otherwise validation fails.
- `inline` supports three forms: `false` / omitted (all indexed), `true` (all matched files inlined), and `string[]` (selector list that inlines only a subset of the group). Selectors accept document IDs (ID within the group base directory), repository-relative or repository-contained absolute `.md` paths, and repository-relative or absolute globs; empty arrays and selectors matching nothing fail validation.
- Inlined documents emit bodies directly and stay out of the index; frontmatter is validated and stripped into a blockquote note, while files without frontmatter (such as `AGENTS.project.md`) are emitted verbatim; multiple files are ordered by entry ID / path.
- A document ID is the wildcard-matched path portion of the `glob`, joined with `/` in order and stripped of `.md`; any number of wildcard segments works; fixed literal segments are excluded from the ID.
- A document has exactly one owner: inline matches within one source exit the index automatically; the same document matched by multiple inline sources, multiple indexed sources, or `always` is an error.
- An explicitly configured source that matches no `.md` file fails by default; set `optional: true` to allow absence (all built-in default sources are optional).
- `custom` marks a project customization layer: `true` targets the built-in public-rules source, `{ target: 'source-name' }` targets another source; it is mutually exclusive with `inline`, and the target must exist, be a non-custom, non-inline rule source with matched documents; non-rule sources cannot be targets. See the next section for the full workflow.

### Cross-locale adaptation (`rules.locale` / `selectorAliases` / `pathAliases`)

Default configs always use canonical English IDs / paths / globs and never rely on `name` for cross-locale matching (`name` may be Chinese/localized and is used only for in-locale references/display). When actual rule paths or locale selectors differ, use `selectorAliases` to map canonical selectors to actual selectors in the current locale (strings or string arrays, one-to-many) and `pathAliases` to map canonical paths; `locale` is declarative only and never scans other locale directories implicitly. Resolution order: match canonical English selectors first, then expand locale aliases, then apply built-in legacy Chinese ID compatibility aliases; unmatched `optional` sources are skipped while non-optional sources fail.

```ts
rules: defineRulesConfig({
  locale: 'zh-CN',
  selectorAliases: {
    'core/document-system': ['core/localized-document-system'],
    'docs/agents/core/*': ['docs/agents/core/*.md'],
  },
  pathAliases: {
    'docs/agents/core/task-execution.md': 'docs/agents/core/localized-task-execution.md',
    'docs/reference/index.md': 'docs/reference-local/index.md',
  },
});
```

### Project customization and integration (`rules.custom`)

Public rules and project-private differences share the same rule IDs. A customization file uses the same relative path and document ID as its base rule, with `description` prefixed by the customization marker required by the builder; the builder emits mandatory pairing text automatically, and `always` sends both base and customization documents to the required-reading gate.

#### Option 1: zero-config directory layout (recommended)

The built-in default sources already follow this layout, so no `sources` configuration is required:

```text
docs/agents/<theme>/<topic>.md                  # public rules (shared baseline)
docs/agents.custom/<theme>/<topic>.md           # project overrides sharing the public ID
docs/agents.custom/private/<theme>/<topic>.md   # private rules without a public baseline
docs/agents.project/<topic>.md                  # project-specific rules
docs/agents.project.custom/<topic>.md           # project-rule overrides (target = Project Rules)
docs/reference/<topic>.md                       # shared references (generates docs/reference/index.md)
docs/runbooks/<topic>.md                        # shared runbooks (generates docs/runbooks/index.md)
docs/records/<topic>.md                         # shared records (generates docs/records/index.md)
docs/reference.local/<topic>.md                 # machine-local references (not committed)
docs/runbooks.local/<topic>.md                  # machine-local runbooks (not committed)
docs/records.local/<topic>.md                   # machine-local records (not committed)
```

```bash
pnpm add -D @uilo/cli-agents-md @uilo/config
pnpm exec uilo-agents-md build                # build AGENTS.md
pnpm exec uilo-agents-md check --only rules   # read-only rule/config validation
```

- Default source order: project note → public rules → project customization → private rules → project rules → project rule customization → local note → local rules → project references → runbooks → project records → local references → local runbooks → local records.
- All default sources are `optional: true`; absent directories are skipped without breaking existing projects. Custom sources that may be absent need explicit `optional: true`. Generated non-rule index paths are automatically excluded from scanning; shared indexes should be gitignored, and local non-rule directories are not committed.
- `README.md` and `AGENTS.md` must be excluded (built-in defaults already do; custom sources need explicit `exclude`) because files without frontmatter otherwise fail validation.
- Mounting can use git submodules or plain directories; public and customization files live in separate sources and index groups.

#### Writing a customization

Public rule `docs/agents/core/security.md`:

```md
---
name: core-security
description: Use when changing security baselines, authentication or secret storage.
---

# Security Baseline

...
```

Project customization `docs/agents.custom/core/security.md`:

```md
---
name: core-security-custom
description: '<customization marker>Use when changing security baselines, authentication or secret storage.'
---

# Security Baseline (Project Customization)

...
```

Rules and behavior:

- Use the same relative path and document ID as the base rule (both are `core/security` above); frontmatter `name` must be globally unique, preferably `<base-name>-custom`.
- The customization `description` must start with the builder's customization marker followed by the target rule's original `description`, with no rewriting or omission.
- Each `(target, document ID)` allows only one customization; the target must be a configured source that is non-custom, non-inline, and matches at least one document.
- Customization files cannot use `inline`; all go to the on-demand index. Target rule files must not reference customization file paths.
- `always` matches every group by ID: `always: ['core/security']` puts both the public and customized entries into the required-reading gate; unmatched IDs are skipped.
- When a custom source has matched entries, the build emits a mandatory pairing block under the on-demand index for each `custom ↔ target` pair, named by source names (no manual text needed), for example (translated):

```text
Mandatory pairing:
- "Project Customization" ↔ "Public Rules": entries sharing the same ID must be read as a pair; when either matches, read the matching entries from both groups (whether in the required-reading gate or the on-demand index), and treat the rule as not followed if either side is missing.
```

- Private rules are ordinary sources without `custom`; they do not need matching public IDs or the customization marker prefix. By default they live under `docs/agents.custom/private/**/*.md` and form a normal index group.
- Invalid targets or files fail `build` preflight and `check --only rules`: missing/unmatched target, target is custom or inline, `custom` combined with `inline`, customization ID not present in target, description not matching the template, multiple customizations for one `(target, ID)`, or target file referencing a customization path.

#### Option 2: explicit configuration (custom source name or target)

When you provide `sources`, it replaces all defaults; list every source the project uses:

```ts
// uilo.config.ts
import { defineUiloConfig } from '@uilo/config/docs';
import { defineRulesConfig } from '@uilo/config/rules';

export default defineUiloConfig({
  rules: defineRulesConfig({
    always: ['core/security'],
    sources: [
      {
        name: 'Public Rules',
        glob: 'docs/agents/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
      },
      {
        name: 'Project Customization',
        custom: { target: 'Public Rules' },
        glob: 'docs/agents.custom/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md', 'docs/agents.custom/private/**'],
        optional: true,
      },
      {
        name: 'Private Rules',
        glob: 'docs/agents.custom/private/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
        optional: true,
      },
      {
        name: 'Project Rules',
        glob: 'docs/agents.project/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
        optional: true,
      },
      {
        name: 'Project Rule Customization',
        custom: { target: 'Project Rules' }, // custom: true targets the built-in public-rules source
        glob: 'docs/agents.project.custom/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
        optional: true,
      },
    ],
  }),
});
```

- If you rename the built-in public-rules group, `custom: true` cannot find its default target; use `custom: { target: 'your-public-source-name' }` explicitly.
- Custom source `glob` / `exclude` follow repository-relative or repository-contained absolute patterns; indexed source globs need wildcards and must share one base directory.

### Built-in default sources

When `sources` is omitted, built-in default sources are used:

| Order | Role                   | `glob`                               | Notes                                                                 |
| ----- | ---------------------- | ------------------------------------ | --------------------------------------------------------------------- |
| 1     | Project notes          | `AGENTS.project.md`                  | `inline: true`, emitted verbatim                                      |
| 2     | Public rules           | `docs/agents/**/*.md`                | excludes `README.md` / `AGENTS.md`                                    |
| 3     | Project customization  | `docs/agents.custom/**/*.md`         | `custom: true`; excludes `README.md`, `AGENTS.md`, `private/`         |
| 4     | Private rules          | `docs/agents.custom/private/**/*.md` | excludes `README.md` / `AGENTS.md`; ordinary indexed source           |
| 5     | Project rules          | `docs/agents.project/**/*.md`        | excludes `README.md` / `AGENTS.md`                                    |
| 6     | Project rule overrides | `docs/agents.project.custom/**/*.md` | `custom` targeting the project-rules source; excludes README / AGENTS |
| 7     | Local notes            | `AGENTS.local.md`                    | `inline: true`, emitted verbatim                                      |
| 8     | Local rules            | `docs/agents.local/**/*.md`          | excludes `README.md` / `AGENTS.md`                                    |
| 9     | Project references     | `docs/reference/**/*.md`             | declares `index`; generates `docs/reference/index.md`                 |
| 10    | Runbooks               | `docs/runbooks/**/*.md`              | declares `index`; generates `docs/runbooks/index.md`                  |
| 11    | Project records        | `docs/records/**/*.md`               | declares `index`; generates `docs/records/index.md`                   |
| 12    | Local references       | `docs/reference.local/**/*.md`       | local only, not committed; generates `docs/reference.local/index.md`  |
| 13    | Local runbooks         | `docs/runbooks.local/**/*.md`        | local only, not committed; generates `docs/runbooks.local/index.md`   |
| 14    | Local records          | `docs/records.local/**/*.md`         | local only, not committed; generates `docs/records.local/index.md`    |

Built-in default source names are localized (Chinese in the default rule set); the labels in the table describe their roles. When authoring English rule documents, use explicit `sources` with your own English names and explicit `custom: { target: ... }` values. The rules source repository (`package.json` name `agent-rules`) defaults to `**/*.md` excluding `README.md` / `AGENTS.md`. Built-in sources are optional and absent files do not fail; generated non-rule index paths are automatically excluded from scanning, shared indexes should be gitignored, and local directories are not committed.

### Customizing defaults

Default sources are exported from `@uilo/config/rules` as `defaultRules` (regular projects) and `defaultRulesRepo` (rule source repository). Use them as the `composeConfig` baseline instead of copying the list manually:

```ts
import { composeConfig, ops, append, map, removeBy } from '@uilo/config';
import { defineUiloConfig } from '@uilo/config/docs';
import { defaultRules, defineRulesConfig } from '@uilo/config/rules';

export default defineUiloConfig({
  rules: composeConfig(
    defaultRules,
    defineRulesConfig({
      always: ['core/rules'],
      sources: ops(
        removeBy('glob', 'docs/agents.local/**/*.md'),
        map((source) =>
          source.glob === 'docs/agents/**/*.md'
            ? {
                ...source,
                desc: 'Read the matching `.md` file under the base directory after judging relevance from its description.',
                exclude: [...(source.exclude ?? []), 'docs/agents/draft/**'],
              }
            : source,
        ),
        append({
          name: 'Project Skills',
          desc: 'Read the matching `<id>/SKILL.md` and its resources after judging relevance from its description.',
          glob: 'skills/*/SKILL.md',
          exclude: ['skills/archive/**'],
        }),
      ),
    }),
  ),
});
```

Common edits:

- **Change one default source**: use `ops(map((source) => source.glob === 'docs/agents/**/*.md' ? { ...source, ... } : source))`; no need to copy the whole list.
- **Append / remove / reorder**: use `ops(append(...))`, `ops(removeBy('glob', 'docs/agents.local/**/*.md'))`, `ops(prepend(...))` or `customize((sources) => ...)`; array order controls inline body order and index group order.
- **Inline a subset of a group**: set `inline: ['security/security-baseline', 'docs/agents/core/function-splitting.md', 'docs/agents/testing/*.md']` on the target source in `map`; unselected documents remain indexed.
- **Inline a whole group**: set the target source `inline: true` (or append `{ name: 'Always Rules', glob: 'docs/agents/security/*.md', inline: true }`).
- **Change required-reading or outputs**: override `always` (ID, repository-relative path or repository-contained absolute path) and `outputs` (`AGENTS.md` / `CLAUDE.md`); `defaultRules` has `always: []`, `outputs: ['AGENTS.md']` and default `limit` / `totalLimit` / `indexLimit` / `purity` (`16384` / `32768` / `120` / `false`).
- Default sources in `defaultRules` carry `optional: true` (missing files do not fail) and keep it after `composeConfig`; newly appended sources are required and fail when unmatched. Writing `sources` without basing on `defaultRules` fully replaces the defaults.

### Generated document structure

Build note → required-reading gate → inline bodies in `sources` order (entries ordered by ID / path within a group) → on-demand index grouped in `sources` order.

Generated fragments and labels are localized by the builder; their structure is:

- Build note: a blockquote stating that the file is generated from the `rules` section of `uilo.config.*`, must not be edited by hand, and should be rebuilt with `uilo-agents-md build`.
- Required-reading gate: output the selected document IDs first, then the full-text reading steps with absolute file paths, and require re-reading after context compression, session resume or missed reads.
- On-demand index: grouped by source name, with each group declaring its absolute base directory once; entries contain only the document ID and its description.

> The compiler currently emits its structural labels in the group language of the rule set; run `build` and inspect the generated output for the exact localized wording.

- Each index group declares its absolute base directory once; entries contain only document ID + description, never repeated absolute or entry paths.
- Documents selected by `always` appear only in the top gate (with absolute paths) and are excluded from the index; documents selected by inline (whole group or selector array) are inlined and do not enter the index.
- Config and rule sources keep repository-relative paths only; absolute paths appear only in the local gitignored outputs.

## Commands and common options

```bash
uilo-agents-md                 # default: equivalent to build
uilo-agents-md build [options] # build rule documents from config; supports --dry-run / --workspace
uilo-agents-md check [options] # read-only: run all applicable checks
```

### Build command (`build`)

- Writes every configured `rules.outputs` rule document (default `AGENTS.md`); content consists of the build note, required-reading gate (`always`), inline source bodies and the source-grouped index.
- Each index group declares one absolute base directory and entries only carry document IDs; the gate prints absolute file paths.
- Atomic writes, idempotent; `--dry-run` prints the plan without writing and exits `1` when files would change.
- `--workspace` also builds nested rule repositories in the workspace; each nested repository uses its own `uilo.config.*` `outputs`, `always` and `sources`, resolving its own root to absolute paths.
- Build preflights config, `sources` scanning, frontmatter, duplicate names / IDs / documents, `always` resolution and the body budget; preflight failure or an over-budget body writes nothing. It does not run component or i18n checks; run `uilo-agents-md check` explicitly.

### Check command (`check`) and facets

`check` selects facets with `--only <list>` / `--skip <list>`; otherwise it enables applicable facets for the target. `check` is always read-only.

| Facet            | Checks                                                                                                                                                                                                 | Notes     |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------- |
| `rules`          | frontmatter, config, duplicate name / ID / document path, `always` resolution, rule document size; links, theme dirs, submodule mounts, plaintext tokens, project header; `sources` config/scan errors | read-only |
| `agents`         | consistency of all configured rule documents (`AGENTS.md` / `CLAUDE.md`) with rule sources; with `--workspace` also nested repositories and rule repo structure checks                                 | read-only |
| `components`     | component `AGENTS.md`, `tests/`, `.en-US.vue` for zh-CN demos                                                                                                                                          | read-only |
| `i18n`           | component i18n locale files and demo text                                                                                                                                                              | read-only |
| `sub-components` | composite `subComponents` spec, implementation, tests and docs                                                                                                                                         | read-only |

### Global and command options

- Global options: `--root <dir>` target repository or component directory (default cwd); `--lang <locale>` human output language (default `en-US`); `--json` single JSON document on stdout; `--no-color` disable ANSI colors; `-h, --help`; `-V, --version`. Global options may appear before or after the command.
- `build`: `--dry-run` show writes/updates only; `--workspace` include nested rule repositories.
- `check`: `--only <facets>`, `--skip <facets>`, `--categories <list>` (component categories, `components` facet only), `--strict` (promote warnings to failures), `--workspace` (include nested repositories in `agents`). Passing the same facet to both `--only` and `--skip` exits `2`.

Commands are limited to `build` (default) and `check`; config fields are `always`, `outputs`, `sources`, `limit`, `totalLimit`, `indexLimit` and `purity`.

### Output and exit codes

- Human mode: diagnostics and build actions go to stderr; the success summary goes to stdout; `--lang` localizes text.
- `--json`: stdout contains one JSON document (`schemaVersion: 1`, `command`, `ok`, `facets`, `summary`, `diagnostics`; `build` also includes `fixes` and optional `dryRun`). Logs and warnings go to stderr and never pollute stdout.
- Exit codes: `0` success (build wrote all changes or had none; check passed); `1` check failed / `build --dry-run` has pending files; `2` usage error, argument conflict, unreadable config or internal error.

### Outputs and mainstream agent compatibility

| Output      | Typical consumers                                             | Notes                                                                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `AGENTS.md` | Codex, Kilo Code, Cursor and other agents reading `AGENTS.md` | Default output and common entry                                                                                                                                                                                               |
| `CLAUDE.md` | Claude Code                                                   | Claude Code also reads `AGENTS.md`, but prefers `CLAUDE.md` when both exist. To generate both, put them in the same `outputs` array so every build produces identical content; never hand-edit one while generating the other |

`outputs` defaults to `AGENTS.md` only; configure `outputs: ['AGENTS.md', 'CLAUDE.md']` to support both agents from one build. Paths in the gate and index are absolute for direct local opening; to commit outputs or reuse across machines, commit config and rule sources and run `build` on the target machine.

## Rule document build contents

| Field           | Required | Constraints                       | Purpose                                                                                                   |
| --------------- | -------- | --------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `name`          | Yes      | ≤64 chars; kebab-case recommended | Unique document name; may be localized and must not contain whitespace/path separators/control characters |
| `description`   | Yes      | ≤1024 chars                       | Index copy that lets agents judge relevance                                                               |
| `license`       | No       | top-level field                   | License identifier                                                                                        |
| `compatibility` | No       | top-level field                   | Compatibility declaration                                                                                 |
| `metadata`      | No       | top-level field                   | The only place for extension fields                                                                       |

- **Document sources**: all scanned documents share frontmatter validation; duplicate `name`, duplicate ID inside a group, the same document matched by multiple indexed sources and missing frontmatter all fail; inline sources validate and strip frontmatter when present; external-index sources additionally validate `index/relatedRules` (`kind` has been removed).
- **Rule document generation**: `build` generates each `AGENTS.md` / `CLAUDE.md` configured by `rules.outputs` from the build note, gate (`always`), inline bodies and source-grouped rule on-demand index (non-rule documents only add aggregated related pointers under rule entries), and writes each non-rule source's separate generated index; changed files are written to temp files and atomically replaced. Idempotent, and `--dry-run` never writes.
- **Index base directories**: each source group appears once with its absolute base directory and entries only carry document ID + description; distinct groups are never merged even under the same parent.
- **Read-only boundary**: `check` never modifies `AGENTS.md` / `CLAUDE.md`, generated non-rule indexes or other version-controlled outputs; missing or stale rule documents are errors, while non-rule generated indexes are verified in memory and need not exist on disk.
- **`agents` facet**: covers consistency of all configured outputs and verifies generated non-rule indexes in memory by default; `--workspace` also covers nested repositories, rule documents, rule scripts, dependencies, submodule mounts and project templates.
- **`rules` facet**: covers rule file validation and rule repository structure checks (theme dirs, links, submodule mounts, project header, plaintext tokens) plus `sources` config, scan, match and metadata validation; rule document checks follow configured `outputs`.
- **`components` / `i18n` / `sub-components` facets**: component directory structure and demos, i18n locale files and demo text, composite `subComponents` implementation and docs; enabled automatically for component targets, or explicitly via `--only` for regular repositories.

## Programmatic API

The package root (`@uilo/cli-agents-md`) exports typed high-level APIs; CLI command internals are private:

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

- `parseFrontmatter(text)`: parse `---` frontmatter and return `{ meta, body, hash }` or `null`.
- `isRulesRepo(root)`: detect the rules source repository (`package.json` name `agent-rules`).
- `collectRuleSources(root, config?, options?)`: scan configured `rules.sources`, returning `{ config, groups, auxiliaryGroups, inlineBlocks, entries, auxiliaryEntries, alwaysEntries, missing, errors, stats }`; rule groups have `name`, optional `desc`, a unified absolute `baseDir` and `entries` sorted by ID / path, while non-rule groups also carry `index`; entries have `id`, `name`, `description`, `title`, `path`, `absPath`, `source`, and non-rule entries add `relatedRules` plus optional `updated`, `docSource`, `verify`.
- `collectRules(root, options?)`: scan indexed documents (excluding inline source bodies), returning `{ rules, missing, stats }`; options include `stateDir` and `useCache`.
- `readRulesConfig(root)`: read and normalize the `rules` section of `uilo.config.*`, returning `{ always, outputs, sources, limit, totalLimit, indexLimit, purity, error }`; omitted `sources` expands to built-in defaults; `limit` defaults to `16384`, `totalLimit` to `32768`, `indexLimit` to `120`, `purity` to `false`.
- `ruleOutputFiles(config)`: return configured rule document outputs, falling back to `['AGENTS.md']`.
- `validateRules(root)`: return `{ errors, rules }` without changing files; validates config, source scan, frontmatter, duplicates, rule/total/index budgets, optional purity, non-rule relations and record metadata.
- `composeAgents(root, rules, config, options?)`: return full rule document text (gate, inline bodies and rule on-demand index; non-rule documents only add aggregated related pointers under matching rule entries); `withIndex: false` excludes the index and related pointers.
- `composeAuxiliaryIndex(group)` / `composeAuxiliaryIndexes(root, groups)`: compose one/all non-rule on-demand index contents and file plans.
- `ruleIndexEntryCount(scan)` / `ruleContentLimitErrors(root, scan, config)`: count rule index entries and return total/index/purity limit errors.
- `agentsBodyBytes(root, rules, config)`: UTF-8 byte size excluding the on-demand index.
- `ruleBodyLimitError(root, rules, config, inlineBlocks?)`: return the over-budget error text, or `null` within `rules.limit`.
- `buildRuleDocuments(root, rules, config, options?)`: preflight config, sources, budgets and relations, then build configured documents (or `options.files` override) and non-rule generated indexes, returning changed files; `dryRun: true` writes nothing.
- `writeAgentsIndex(root, rules, config, file?)`: compatibility single-file writer that atomically writes `AGENTS.md` (or the given file) and returns the absolute path.
- `DEFAULT_RULE_LIMIT`: default rule-entry body budget `16384` bytes; `DEFAULT_TOTAL_LIMIT` is `32768` and `DEFAULT_INDEX_LIMIT` is `120`.
- `RULE_SOURCE_KINDS`: retained compatibility source-kind constant; `DEFAULT_PURITY_PATTERNS` holds the default purity patterns.
- `RULE_DOCUMENT_FILES`: supported rule document names `['AGENTS.md', 'CLAUDE.md']`.
- `RULE_THEME_NAMES`: built-in rule theme directory names. See the API reference for types such as `RuleSource`, `NormalizedRuleSource`, `RuleEntry`, `RuleSourceGroup`, `InlineSourceBlock`, `CollectRuleSourcesResult`, `RulesConfigResult`.

See the API reference at the end of this README for full signatures and fields.

## CI and release checks

```bash
# CI read-only check: all applicable facets in one process
pnpm exec uilo-agents-md check

# Only selected facets with machine-readable JSON
pnpm exec uilo-agents-md check --only rules,agents --json

# Check nested rule repositories in a monorepo
pnpm exec uilo-agents-md check --only agents --workspace --json

# Local rule document build (default command; do not replace read-only check in CI)
pnpm exec uilo-agents-md build
pnpm exec uilo-agents-md build --workspace
```

- After installing independently, a sub-repository can build rule documents with `uilo-agents-md build` and validate its `uilo.config.*` `rules` section, rule documents and component structure with `uilo-agents-md check`; root `pnpm test:rules` covers this package's tests and the rules pipeline.
- Changing build or check behavior requires updating this package's tests and root rule tests.

## FAQ and troubleshooting

**`check` reports missing or stale rule documents**: run `uilo-agents-md build` to regenerate; `check` is read-only and never writes.

**`sources` reports unmatched files**: explicit sources must match at least one file; confirm `glob` / `exclude` are root-relative, files end with `.md`, and they are not under skipped directories such as `node_modules`, `.git` or `dist`. Only default sources may be absent.

**inline and index conflicts**: within one source, inline matches exit the index automatically; cross-source duplicates or conflicts with `always` fail; merge or drop one source.

**Body exceeds `rules.limit`**: the build note, `always` gate and all inline bodies count toward the budget, which defaults to 16384 bytes and can be changed with `rules.limit` (UTF-8 bytes). First trim inline sources or move them to indexed sources (omit `inline` or set `false`), keeping only entry points in the gate; raise `rules.limit` when the project genuinely needs more. The on-demand index does not count toward the budget, but it still enters context with the entry document. Adjust `rules.totalLimit` / `rules.indexLimit` when total size or index entries exceed limits; move status/record terms out of rules or disable `rules.purity` as appropriate.

**Non-rule document/index errors**: external-index sources (declaring `index`) require `desc` and a separate `index` path; non-rule frontmatter requires `relatedRules` pointing to existing rule IDs (`kind` has been removed). Run `uilo-agents-md build` after source changes to rebuild generated indexes; read-only `check` computes and validates them against the sources in memory without relying on ignored index files.

**Claude Code does not read `AGENTS.md`**: Claude Code prefers `CLAUDE.md` when both files exist in the same directory; set `outputs` to `['AGENTS.md', 'CLAUDE.md']` and ensure generated files are where the agent reads.

**Monorepo sub-repositories are not updated**: each sub-repository needs its own `uilo.config.*`; run `uilo-agents-md build --workspace` at the root and validate with `uilo-agents-md check --workspace`.

## Conventions

- Rule documents follow the Agent Skills spec; extension fields belong in `metadata`.
- Prefer repository-relative paths in config and rule sources; generated `AGENTS.md` / `CLAUDE.md` are local gitignored outputs and contain absolute paths (gate and index base directories), never written back to rule sources or config.
- Output files are determined only by `rules.outputs` (`AGENTS.md` / `CLAUDE.md`); do not replace the build with scripts or manual copies.
- `sources` separates rules from external-index non-rule sources by whether `index` is declared: non-rule sources require `desc` + `index`, reject `inline`/`custom`, and documents attach to matching rule index entries via `relatedRules` while getting a separate on-demand index; Skills are not special-cased, copied, installed or distributed.
- Skipped directories: `node_modules`, `.git`, `dist`, `build`, `coverage`, `.vitepress`, `.turbo`, `.cache` and `templates`.

## Commands

### `uilo-agents-md`

Uilo AGENTS.md Builder and check CLI

**Usage**: `uilo-agents-md [command] [options]`

| Options      | Type    | Default | Description                              |
| ------------ | ------- | ------- | ---------------------------------------- |
| `--root`     | string  | —       | Target repository or component directory |
| `--lang`     | string  | `en-US` | Output language                          |
| `--json`     | boolean | —       | Structured output                        |
| `--no-color` | boolean | —       | Disable ANSI colors                      |

### `build`

Build rule documents (AGENTS.md / CLAUDE.md) from config (default)

**Usage**: `uilo-agents-md build [options]`

| Options       | Type    | Default | Description                                        |
| ------------- | ------- | ------- | -------------------------------------------------- |
| `--dry-run`   | boolean | —       | Show actions without writing                       |
| `--workspace` | boolean | —       | Include nested rule repositories in build or check |

### `check`

Read-only checks for rule docs, rules and component structure (CI gate)

**Usage**: `uilo-agents-md check [options]`

| Options        | Type    | Default | Description                                                  |
| -------------- | ------- | ------- | ------------------------------------------------------------ |
| `--only`       | string  | —       | Run only these comma-separated facets                        |
| `--skip`       | string  | —       | Skip these comma-separated facets                            |
| `--categories` | string  | —       | Comma separated component categories (components facet only) |
| `--strict`     | boolean | —       | Promote warnings to failures                                 |
| `--workspace`  | boolean | —       | Include nested rule repositories in build or check           |

<details>
<summary>API reference (expand)</summary>

## API

### Functions

#### `parseFrontmatter`

```ts
parseFrontmatter(text: string): ParsedFrontmatter | null
```

Parse `---` frontmatter; return null when absent.

| Parameter | Type     | Default | Description |
| --------- | -------- | ------- | ----------- |
| `text`    | `string` | —       | —           |

**Returns**: `ParsedFrontmatter | null`

#### `isRulesRepo`

```ts
isRulesRepo(root: string): boolean
```

Check whether the directory is the rules source repository.

| Parameter | Type     | Default | Description |
| --------- | -------- | ------- | ----------- |
| `root`    | `string` | —       | —           |

**Returns**: `boolean`

#### `collectRuleSources`

```ts
collectRuleSources(root: string, config?: Partial<RulesConfigResult> | Record<string, unknown>, options?: CollectRulesOptions): CollectRuleSourcesResult
```

Scan configured sources and return groups, inline blocks, entries, resolved always entries and errors.

| Parameter  | Type                                                    | Default | Description |
| ---------- | ------------------------------------------------------- | ------- | ----------- |
| `root`     | `string`                                                | —       | —           |
| `config?`  | `Partial<RulesConfigResult> \| Record<string, unknown>` | —       | —           |
| `options?` | `CollectRulesOptions`                                   | —       | —           |

**Returns**: `CollectRuleSourcesResult`

#### `collectRules`

```ts
collectRules(root: string, options?: CollectRulesOptions): CollectRulesResult
```

Scan indexed documents from configured sources (excluding inline source bodies).

| Parameter  | Type                  | Default | Description |
| ---------- | --------------------- | ------- | ----------- |
| `root`     | `string`              | —       | —           |
| `options?` | `CollectRulesOptions` | —       | —           |

**Returns**: `CollectRulesResult`

#### `readRulesConfig`

```ts
readRulesConfig(root: string): RulesConfigResult
```

Read and normalize the `rules` section from `uilo.config.ts > .mjs > .js > .json`.

| Parameter | Type     | Default | Description |
| --------- | -------- | ------- | ----------- |
| `root`    | `string` | —       | —           |

**Returns**: `RulesConfigResult`

#### `validateRules`

```ts
validateRules(root: string): ValidateRulesResult
```

Validate config, sources, frontmatter, duplicates and body size.

| Parameter | Type     | Default | Description |
| --------- | -------- | ------- | ----------- |
| `root`    | `string` | —       | —           |

**Returns**: `ValidateRulesResult`

#### `composeAgents`

```ts
composeAgents(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>, options?: ComposeAgentsOptions): string
```

Compose rule document content: gate, inline source bodies and on-demand index.

| Parameter  | Type                                           | Default | Description |
| ---------- | ---------------------------------------------- | ------- | ----------- |
| `root`     | `string`                                       | —       | —           |
| `rules`    | `RuleEntry[]`                                  | —       | —           |
| `config`   | `RulesConfigResult \| Record<string, unknown>` | —       | —           |
| `options?` | `ComposeAgentsOptions`                         | —       | —           |

**Returns**: `string`

#### `composeAuxiliaryIndex`

```ts
composeAuxiliaryIndex(group: RuleSourceGroup): string
```

Compose one non-rule index document.

| Parameter | Type              | Default | Description |
| --------- | ----------------- | ------- | ----------- |
| `group`   | `RuleSourceGroup` | —       | —           |

**Returns**: `string`

#### `composeAuxiliaryIndexes`

```ts
composeAuxiliaryIndexes(root: string, groups: RuleSourceGroup[]): AuxiliaryIndexFile[]
```

Compose all non-rule index files in config order.

| Parameter | Type                | Default | Description |
| --------- | ------------------- | ------- | ----------- |
| `root`    | `string`            | —       | —           |
| `groups`  | `RuleSourceGroup[]` | —       | —           |

**Returns**: `AuxiliaryIndexFile[]`

#### `ruleIndexEntryCount`

```ts
ruleIndexEntryCount(scan: {
  groups: RuleSourceGroup[];
  alwaysEntries?: RuleEntry[];
}): number
```

Count rule index entries (excluding always and inline).

| Parameter | Type                                                              | Default | Description |
| --------- | ----------------------------------------------------------------- | ------- | ----------- |
| `scan`    | `{   groups: RuleSourceGroup[];   alwaysEntries?: RuleEntry[]; }` | —       | —           |

**Returns**: `number`

#### `ruleContentLimitErrors`

```ts
ruleContentLimitErrors(root: string, scan: CollectRuleSourcesResult, config: RulesConfigResult | Record<string, unknown>): string[]
```

Validate rule body/total size, index count and optional purity markers.

| Parameter | Type                                           | Default | Description |
| --------- | ---------------------------------------------- | ------- | ----------- |
| `root`    | `string`                                       | —       | —           |
| `scan`    | `CollectRuleSourcesResult`                     | —       | —           |
| `config`  | `RulesConfigResult \| Record<string, unknown>` | —       | —           |

**Returns**: `string[]`

#### `agentsBodyBytes`

```ts
agentsBodyBytes(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>): number
```

Compute rule document byte size without the on-demand index.

| Parameter | Type                                           | Default | Description |
| --------- | ---------------------------------------------- | ------- | ----------- |
| `root`    | `string`                                       | —       | —           |
| `rules`   | `RuleEntry[]`                                  | —       | —           |
| `config`  | `RulesConfigResult \| Record<string, unknown>` | —       | —           |

**Returns**: `number`

#### `ruleBodyLimitError`

```ts
ruleBodyLimitError(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>, inlineBlocks?: InlineSourceBlock[]): string | null
```

Return the rule document body limit error, or null when within budget.

| Parameter       | Type                                           | Default | Description |
| --------------- | ---------------------------------------------- | ------- | ----------- |
| `root`          | `string`                                       | —       | —           |
| `rules`         | `RuleEntry[]`                                  | —       | —           |
| `config`        | `RulesConfigResult \| Record<string, unknown>` | —       | —           |
| `inlineBlocks?` | `InlineSourceBlock[]`                          | —       | —           |

**Returns**: `string | null`

#### `ruleOutputFiles`

```ts
ruleOutputFiles(config: RulesConfigResult): RuleDocumentTarget[]
```

Get configured rule document outputs, falling back to `AGENTS.md`.

| Parameter | Type                | Default | Description |
| --------- | ------------------- | ------- | ----------- |
| `config`  | `RulesConfigResult` | —       | —           |

**Returns**: `RuleDocumentTarget[]`

#### `buildRuleDocuments`

```ts
buildRuleDocuments(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>, options?: BuildRuleDocumentsOptions): RuleDocumentChange[]
```

Build rule documents (AGENTS.md / CLAUDE.md) from config and atomically write changed files.

| Parameter  | Type                                           | Default | Description |
| ---------- | ---------------------------------------------- | ------- | ----------- |
| `root`     | `string`                                       | —       | —           |
| `rules`    | `RuleEntry[]`                                  | —       | —           |
| `config`   | `RulesConfigResult \| Record<string, unknown>` | —       | —           |
| `options?` | `BuildRuleDocumentsOptions`                    | —       | —           |

**Returns**: `RuleDocumentChange[]`

#### `writeAgentsIndex`

```ts
writeAgentsIndex(root: string, rules: RuleEntry[], config: RulesConfigResult | Record<string, unknown>, file?: string): string
```

Atomically write the AGENTS.md index file and return the target path.

| Parameter | Type                                           | Default | Description |
| --------- | ---------------------------------------------- | ------- | ----------- |
| `root`    | `string`                                       | —       | —           |
| `rules`   | `RuleEntry[]`                                  | —       | —           |
| `config`  | `RulesConfigResult \| Record<string, unknown>` | —       | —           |
| `file?`   | `string`                                       | —       | —           |

**Returns**: `string`

### Variables

| Variable                  | Type                                                  | Value | Description                                           |
| ------------------------- | ----------------------------------------------------- | ----- | ----------------------------------------------------- |
| `RULE_THEME_NAMES`        | `readonly string[]`                                   | —     | Built-in rule theme directory names.                  |
| `DEFAULT_RULE_LIMIT`      | `number`                                              | —     | Default rule document body budget (16384 bytes).      |
| `DEFAULT_TOTAL_LIMIT`     | `number`                                              | —     | Default total rule document budget (32768 bytes).     |
| `DEFAULT_INDEX_LIMIT`     | `number`                                              | —     | Default rule index entry limit (120).                 |
| `RULE_SOURCE_KINDS`       | `readonly ['rule', 'reference', 'runbook', 'record']` | —     | Retained compatibility document source kind constant. |
| `DEFAULT_PURITY_PATTERNS` | `readonly [string, RegExp][]`                         | —     | Default rule purity patterns.                         |
| `RULE_DOCUMENT_FILES`     | `readonly RuleDocumentTarget[]`                       | —     | Supported rule document file names.                   |

### Type definitions

#### `FrontmatterMeta`

Metadata parsed from frontmatter.

| Field            | Type                     | Default | Description                                                                           |
| ---------------- | ------------------------ | ------- | ------------------------------------------------------------------------------------- |
| `name?`          | `string`                 | `—`     | Agent Skills name.                                                                    |
| `description?`   | `string`                 | `—`     | Trigger description.                                                                  |
| `license?`       | `string`                 | `—`     | License.                                                                              |
| `compatibility?` | `string`                 | `—`     | Compatibility note.                                                                   |
| `metadata?`      | `Record<string, string>` | `—`     | Extended metadata (string values only; relatedRules/updated/source/verify live here). |
| `allowed-tools?` | `string`                 | `—`     | Allowed tools.                                                                        |

#### `ParsedFrontmatter`

Parsed frontmatter result.

| Field  | Type              | Default | Description                    |
| ------ | ----------------- | ------- | ------------------------------ |
| `meta` | `FrontmatterMeta` | `—`     | Parsed metadata.               |
| `body` | `string`          | `—`     | Content following frontmatter. |
| `hash` | `string`          | `—`     | SHA-256 of the original text.  |

#### `RuleEntry`

Document entry summary.

| Field           | Type       | Default | Description                                            |
| --------------- | ---------- | ------- | ------------------------------------------------------ |
| `id`            | `string`   | `—`     | Document ID (wildcard part of the glob without `.md`). |
| `name?`         | `string`   | `—`     | Agent Skills name.                                     |
| `description?`  | `string`   | `—`     | Description.                                           |
| `title`         | `string`   | `—`     | File title.                                            |
| `path`          | `string`   | `—`     | Path relative to the repository root.                  |
| `absPath`       | `string`   | `—`     | Absolute file path.                                    |
| `source`        | `string`   | `—`     | Name of the owning source.                             |
| `relatedRules?` | `string[]` | `—`     | Related rule IDs for non-rule documents.               |
| `updated?`      | `string`   | `—`     | Update date for non-rule documents.                    |
| `docSource?`    | `string`   | `—`     | Source for record documents.                           |
| `verify?`       | `string`   | `—`     | Verification command for record documents.             |

#### `RuleSource`

Document source configuration.

| Field           | Type                             | Default | Description                                                                                                                |
| --------------- | -------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------- |
| `name`          | `string`                         | `—`     | Unique group name.                                                                                                         |
| `desc?`         | `string`                         | `—`     | Optional usage guidance; inherits the shared default when omitted.                                                         |
| `glob`          | `string \| string[]`             | `—`     | Repository-relative or absolute glob; multiple globs must share one base directory.                                        |
| `exclude?`      | `string \| string[]`             | `—`     | Exclusion globs.                                                                                                           |
| `inline?`       | `boolean \| string[]`            | `—`     | Inline matched files: `true` inlines all; `string[]` selects by glob, path or document ID.                                 |
| `custom?`       | `boolean \| { target?: string }` | `—`     | Custom source targeting a rule source; mutually exclusive with `inline`.                                                   |
| `relatedRules?` | `string[]`                       | `—`     | Default related rule references (rule name or id) for external-index documents.                                            |
| `optional?`     | `boolean`                        | `—`     | Whether the source may match nothing (built-in defaults use true; explicit sources default false and fail when unmatched). |
| `index?`        | `string`                         | `—`     | Generated index path for non-rule sources (repo-relative `.md`); declaring index marks an external-index document.         |

#### `NormalizedRuleSource`

Normalized document source configuration.

| Field           | Type                  | Default | Description                                                   |
| --------------- | --------------------- | ------- | ------------------------------------------------------------- |
| `name`          | `string`              | `—`     | Group name.                                                   |
| `desc?`         | `string`              | `—`     | Optional usage guidance.                                      |
| `glob`          | `string[]`            | `—`     | Normalized repository-relative globs.                         |
| `exclude`       | `string[]`            | `—`     | Normalized exclusion globs.                                   |
| `inline`        | `boolean \| string[]` | `—`     | Inline setting: boolean or selector list.                     |
| `customTarget?` | `string`              | `—`     | Custom target source name (custom sources only).              |
| `relatedRules?` | `string[]`            | `—`     | Default related rule references for external-index documents. |
| `optional?`     | `boolean`             | `—`     | Whether this is an optional built-in source.                  |
| `index?`        | `string`              | `—`     | Generated index path for non-rule sources.                    |

#### `RulesConfigResult`

Result of reading the `rules` section of `uilo.config.*`.

| Field               | Type                       | Default | Description                                                                                                                             |
| ------------------- | -------------------------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `always`            | `string[]`                 | `—`     | Always-reading selectors (document ID or repository path).                                                                              |
| `outputs`           | `RuleDocumentTarget[]`     | `—`     | Rule documents to build; defaults to `['AGENTS.md']`.                                                                                   |
| `sources`           | `NormalizedRuleSource[]`   | `—`     | Normalized document sources; built-in defaults when omitted.                                                                            |
| `limit`             | `number`                   | `—`     | Rule document body budget in UTF-8 bytes; defaults to 16384; the on-demand index is excluded but still consumes context with the entry. |
| `totalLimit`        | `number`                   | `—`     | Total generated rule document budget (bytes, includes indices and entries), defaults to 32768.                                          |
| `indexLimit`        | `number`                   | `—`     | Max rule index entries, defaults to 120.                                                                                                |
| `purity`            | `boolean`                  | `—`     | Whether to reject record/status markers in rule documents, defaults to false.                                                           |
| `minimalBootstrap?` | `boolean`                  | `—`     | Minimal bootstrap protection, defaults to true.                                                                                         |
| `locale?`           | `string \| null`           | `—`     | Declared current rule locale.                                                                                                           |
| `selectorAliases?`  | `Record<string, string[]>` | `—`     | Canonical-to-actual selector aliases.                                                                                                   |
| `pathAliases?`      | `Record<string, string[]>` | `—`     | Canonical-to-actual path aliases.                                                                                                       |
| `error`             | `string \| null`           | `—`     | Config load or validation error; null on success.                                                                                       |

#### `InlineSourceFile`

File matched by an inline source.

| Field     | Type     | Default | Description                           |
| --------- | -------- | ------- | ------------------------------------- |
| `path`    | `string` | `—`     | Path relative to the repository root. |
| `absPath` | `string` | `—`     | Absolute file path.                   |
| `content` | `string` | `—`     | File content.                         |

#### `InlineSourceBlock`

Inline source result block.

| Field   | Type                 | Default | Description                   |
| ------- | -------------------- | ------- | ----------------------------- |
| `name`  | `string`             | `—`     | Group name.                   |
| `desc?` | `string`             | `—`     | Optional usage guidance.      |
| `files` | `InlineSourceFile[]` | `—`     | Matched files sorted by path. |

#### `RuleSourceGroup`

Index group result.

| Field     | Type          | Default | Description                               |
| --------- | ------------- | ------- | ----------------------------------------- |
| `name`    | `string`      | `—`     | Group name.                               |
| `desc?`   | `string`      | `—`     | Optional usage guidance.                  |
| `baseDir` | `string`      | `—`     | Unified absolute base directory.          |
| `entries` | `RuleEntry[]` | `—`     | Entries sorted by ID / path.              |
| `index?`  | `string`      | `—`     | Generated index path for non-rule groups. |

#### `CollectRulesOptions`

Options for collecting document sources.

| Field       | Type      | Default | Description                                                  |
| ----------- | --------- | ------- | ------------------------------------------------------------ |
| `stateDir?` | `string`  | `—`     | Index cache directory, defaults to `.kilo/state`.            |
| `useCache?` | `boolean` | `—`     | Whether to read and write the index cache, defaults to true. |

#### `CollectRulesResult`

Rule collection result.

| Field     | Type                                                                                                                          | Default | Description                    |
| --------- | ----------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------ |
| `rules`   | `RuleEntry[]`                                                                                                                 | `—`     | Parsed indexed documents.      |
| `missing` | `string[]`                                                                                                                    | `—`     | Files missing frontmatter.     |
| `stats`   | `{     /** Files parsed in this run. */     parsedFiles: number;     /** Total files scanned. */     totalFiles: number;   }` | `—`     | Parse statistics for this run. |

#### `CollectRuleSourcesResult`

Document source collection result.

| Field              | Type                                                                                                                          | Default | Description                                            |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------------------------ |
| `config`           | `RulesConfigResult`                                                                                                           | `—`     | Normalized config.                                     |
| `groups`           | `RuleSourceGroup[]`                                                                                                           | `—`     | Index groups in configured order.                      |
| `auxiliaryGroups`  | `RuleSourceGroup[]`                                                                                                           | `—`     | Non-rule groups in configured order.                   |
| `inlineBlocks`     | `InlineSourceBlock[]`                                                                                                         | `—`     | Inline blocks in configured order.                     |
| `entries`          | `RuleEntry[]`                                                                                                                 | `—`     | All indexed entries in group order.                    |
| `auxiliaryEntries` | `RuleEntry[]`                                                                                                                 | `—`     | Non-rule entries in group order.                       |
| `alwaysEntries`    | `RuleEntry[]`                                                                                                                 | `—`     | Resolved always entries in config order, deduplicated. |
| `missing`          | `string[]`                                                                                                                    | `—`     | Files missing frontmatter.                             |
| `errors`           | `string[]`                                                                                                                    | `—`     | Config, glob, match and metadata errors.               |
| `stats`            | `{     /** Files parsed in this run. */     parsedFiles: number;     /** Total files scanned. */     totalFiles: number;   }` | `—`     | Parse statistics.                                      |

#### `RuleDocumentTarget`

Supported rule document output targets.

```ts
'AGENTS.md' | 'CLAUDE.md';
```

#### `BuildRuleDocumentsOptions`

Options for building rule documents.

| Field     | Type       | Default | Description                                            |
| --------- | ---------- | ------- | ------------------------------------------------------ |
| `dryRun?` | `boolean`  | `—`     | Compute changes without writing files.                 |
| `files?`  | `string[]` | `—`     | Override target files; defaults to configured outputs. |

#### `RuleDocumentChange`

Single rule document build result.

| Field    | Type                                                                                                                  | Default | Description                           |
| -------- | --------------------------------------------------------------------------------------------------------------------- | ------- | ------------------------------------- |
| `code`   | `\| 'agents/generated'     \| 'agents/updated'     \| 'agents/auxiliary-generated'     \| 'agents/auxiliary-updated'` | `—`     | Diagnostic code.                      |
| `path`   | `string`                                                                                                              | `—`     | Path relative to the repository root. |
| `action` | `'write' \| 'update'`                                                                                                 | `—`     | Write action.                         |

#### `ValidateRulesResult`

Rule validation result.

| Field    | Type          | Default | Description        |
| -------- | ------------- | ------- | ------------------ |
| `errors` | `string[]`    | `—`     | Validation errors. |
| `rules`  | `RuleEntry[]` | `—`     | Collected entries. |

#### `ComposeAgentsOptions`

Options for composing rule documents.

| Field        | Type      | Default | Description                                               |
| ------------ | --------- | ------- | --------------------------------------------------------- |
| `withIndex?` | `boolean` | `—`     | Whether to include the on-demand index, defaults to true. |

#### `AuxiliaryIndexFile`

Generated non-rule index file.

| Field     | Type              | Default | Description               |
| --------- | ----------------- | ------- | ------------------------- |
| `group`   | `RuleSourceGroup` | `—`     | Owning non-rule group.    |
| `path`    | `string`          | `—`     | Repository-relative path. |
| `absPath` | `string`          | `—`     | Absolute path.            |
| `content` | `string`          | `—`     | Generated content.        |

</details>
