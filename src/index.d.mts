/** frontmatter 解析出的元数据。 @en Metadata parsed from frontmatter. */
export interface FrontmatterMeta {
  /** Agent Skills 规范 name。 @en Agent Skills name. */
  name?: string;
  /** 触发说明。 @en Trigger description. */
  description?: string;
  /** 许可证。 @en License. */
  license?: string;
  /** 兼容性说明。 @en Compatibility note. */
  compatibility?: string;
  /** 扩展元数据。 @en Extended metadata. */
  metadata?: Record<string, unknown>;
  /** 其他字段。 @en Other fields. */
  [key: string]: unknown;
}

/** frontmatter 解析结果。 @en Parsed frontmatter result. */
export interface ParsedFrontmatter {
  /** 解析出的元数据。 @en Parsed metadata. */
  meta: FrontmatterMeta;
  /** frontmatter 之后的正文。 @en Content following frontmatter. */
  body: string;
  /** 原文 SHA-256。 @en SHA-256 of the original text. */
  hash: string;
}

/** 文档条目摘要。 @en Document entry summary. */
export interface RuleEntry {
  /** 文档 ID（glob 通配符匹配的部分，去掉 `.md`）。 @en Document ID (wildcard part of the glob without `.md`). */
  id: string;
  /** Agent Skills name。 @en Agent Skills name. */
  name?: string;
  /** 用途说明。 @en Description. */
  description?: string;
  /** 文件标题。 @en File title. */
  title: string;
  /** 相对仓库根目录的路径。 @en Path relative to the repository root. */
  path: string;
  /** 文件绝对路径。 @en Absolute file path. */
  absPath: string;
  /** 所属 source 的 name。 @en Name of the owning source. */
  source: string;
}

/** 文档源配置。 @en Document source configuration. */
export interface RuleSource {
  /** 分组名，全局唯一。 @en Unique group name. */
  name: string;
  /** 可选的使用说明，省略时继承统一默认说明。 @en Optional usage guidance; inherits the shared default when omitted. */
  desc?: string;
  /** 仓库内相对或绝对 glob；多个 glob 需共享同一基准目录。 @en Repository-relative or absolute glob; multiple globs must share one base directory. */
  glob: string | string[];
  /** 排除 glob。 @en Exclusion globs. */
  exclude?: string | string[];
  /** 是否内联命中文件：`true` 全部内联，`string[]` 为 glob / 路径 / 文档 ID 选择器。 @en Inline matched files: `true` inlines all; `string[]` selects by glob, path or document ID. */
  inline?: boolean | string[];
  /** 是否允许缺失（默认源内置使用 true；显式源默认 false 且未匹配报错）。 @en Whether the source may match nothing (built-in defaults use true; explicit sources default false and fail when unmatched). */
  optional?: boolean;
}

/** 规范化后的文档源配置。 @en Normalized document source configuration. */
export interface NormalizedRuleSource {
  /** 分组名。 @en Group name. */
  name: string;
  /** 可选使用说明。 @en Optional usage guidance. */
  desc?: string;
  /** 规范化后的仓库相对 glob 列表。 @en Normalized repository-relative globs. */
  glob: string[];
  /** 规范化后的排除 glob 列表。 @en Normalized exclusion globs. */
  exclude: string[];
  /** 内联配置：布尔值或选择器列表。 @en Inline setting: boolean or selector list. */
  inline: boolean | string[];
  /** 是否为默认可选源。 @en Whether this is an optional built-in source. */
  optional?: boolean;
}

/** `uilo.config.*` 的 `rules` 段读取结果。 @en Result of reading the `rules` section of `uilo.config.*`. */
export interface RulesConfigResult {
  /** 必读规则选择器（文档 ID 或仓库内路径）。 @en Always-reading selectors (document ID or repository path). */
  always: string[];
  /** 构建输出的规则文档；省略时默认 `['AGENTS.md']`。 @en Rule documents to build; defaults to `['AGENTS.md']`. */
  outputs: RuleDocumentTarget[];
  /** 规范化后的文档源；省略配置时使用内置默认源。 @en Normalized document sources; built-in defaults when omitted. */
  sources: NormalizedRuleSource[];
  /** 规则文档正文预算（UTF-8 字节），默认 16384；按需索引不计入但仍随入口占上下文。 @en Rule document body budget in UTF-8 bytes; defaults to 16384; the on-demand index is excluded but still consumes context with the entry. */
  limit: number;
  /** 配置加载或校验错误；成功为 null。 @en Config load or validation error; null on success. */
  error: string | null;
}

/** 内联源命中的文件。 @en File matched by an inline source. */
export interface InlineSourceFile {
  /** 相对仓库根目录的路径。 @en Path relative to the repository root. */
  path: string;
  /** 文件绝对路径。 @en Absolute file path. */
  absPath: string;
  /** 文件正文。 @en File content. */
  content: string;
}

/** 内联源结果块。 @en Inline source result block. */
export interface InlineSourceBlock {
  /** 分组名。 @en Group name. */
  name: string;
  /** 可选使用说明。 @en Optional usage guidance. */
  desc?: string;
  /** 命中文件（按路径排序）。 @en Matched files sorted by path. */
  files: InlineSourceFile[];
}

/** 索引分组结果。 @en Index group result. */
export interface RuleSourceGroup {
  /** 分组名。 @en Group name. */
  name: string;
  /** 可选使用说明。 @en Optional usage guidance. */
  desc?: string;
  /** 统一绝对基准目录。 @en Unified absolute base directory. */
  baseDir: string;
  /** 按 ID / 路径排序的文档条目。 @en Entries sorted by ID / path. */
  entries: RuleEntry[];
}

/** 收集文档源选项。 @en Options for collecting document sources. */
export interface CollectRulesOptions {
  /** 索引缓存目录，默认 `.kilo/state`。 @en Index cache directory, defaults to `.kilo/state`. */
  stateDir?: string;
  /** 是否读写索引缓存，默认 true。 @en Whether to read and write the index cache, defaults to true. */
  useCache?: boolean;
}

/** 收集规则结果。 @en Rule collection result. */
export interface CollectRulesResult {
  /** 已解析的索引文档。 @en Parsed indexed documents. */
  rules: RuleEntry[];
  /** 缺少 frontmatter 的文件。 @en Files missing frontmatter. */
  missing: string[];
  /** 本次解析统计。 @en Parse statistics for this run. */
  stats: {
    /** 本次新解析文件数。 @en Files parsed in this run. */
    parsedFiles: number;
    /** 扫描文件总数。 @en Total files scanned. */
    totalFiles: number;
  };
}

/** 收集文档源结果。 @en Document source collection result. */
export interface CollectRuleSourcesResult {
  /** 规范化配置。 @en Normalized config. */
  config: RulesConfigResult;
  /** 索引分组（配置顺序）。 @en Index groups in configured order. */
  groups: RuleSourceGroup[];
  /** 内联正文块（配置顺序）。 @en Inline blocks in configured order. */
  inlineBlocks: InlineSourceBlock[];
  /** 全部索引文档（分组顺序）。 @en All indexed entries in group order. */
  entries: RuleEntry[];
  /** `always` 解析出的文档（配置顺序，去重）。 @en Resolved always entries in config order, deduplicated. */
  alwaysEntries: RuleEntry[];
  /** 缺少 frontmatter 的文件。 @en Files missing frontmatter. */
  missing: string[];
  /** 配置、glob、匹配与元数据错误。 @en Config, glob, match and metadata errors. */
  errors: string[];
  /** 解析统计。 @en Parse statistics. */
  stats: {
    /** 本次新解析文件数。 @en Files parsed in this run. */
    parsedFiles: number;
    /** 扫描文件总数。 @en Total files scanned. */
    totalFiles: number;
  };
}

/** 规则文档输出目标。 @en Supported rule document output targets. */
export type RuleDocumentTarget = 'AGENTS.md' | 'CLAUDE.md';

/** 规则文档构建选项。 @en Options for building rule documents. */
export interface BuildRuleDocumentsOptions {
  /** 只计算变化，不写盘。 @en Compute changes without writing files. */
  dryRun?: boolean;
  /** 覆盖构建文件列表；省略时使用配置的 outputs。 @en Override target files; defaults to configured outputs. */
  files?: string[];
}

/** 单个规则文档构建结果。 @en Single rule document build result. */
export interface RuleDocumentChange {
  /** 诊断代码。 @en Diagnostic code. */
  code: 'agents/generated' | 'agents/updated';
  /** 相对仓库根目录的路径。 @en Path relative to the repository root. */
  path: string;
  /** 写入动作。 @en Write action. */
  action: 'write' | 'update';
}

/** 校验规则结果。 @en Rule validation result. */
export interface ValidateRulesResult {
  /** 校验错误列表。 @en Validation errors. */
  errors: string[];
  /** 已收集文档。 @en Collected entries. */
  rules: RuleEntry[];
}

/** 生成规则文档选项。 @en Options for composing rule documents. */
export interface ComposeAgentsOptions {
  /** 是否包含按需索引，默认 true。 @en Whether to include the on-demand index, defaults to true. */
  withIndex?: boolean;
}

/** 内置规则主题目录名。 @en Built-in rule theme directory names. */
export declare const RULE_THEME_NAMES: readonly string[];

/** 规则文档正文默认预算（16384 字节）。 @en Default rule document body budget (16384 bytes). */
export declare const DEFAULT_RULE_LIMIT: number;

/** 支持的规则文档文件名。 @en Supported rule document file names. */
export declare const RULE_DOCUMENT_FILES: readonly RuleDocumentTarget[];

/**
 * 解析 `---` frontmatter；缺失时返回 null。
 * @en Parse `---` frontmatter; return null when absent.
 */
export declare function parseFrontmatter(text: string): ParsedFrontmatter | null;

/**
 * 判断目录是否为规则源仓库（`package.json` name 为 agent-rules）。
 * @en Check whether the directory is the rules source repository.
 */
export declare function isRulesRepo(root: string): boolean;

/**
 * 扫描配置的 sources；返回分组、内联块、条目、always 解析结果与错误。
 * @en Scan configured sources and return groups, inline blocks, entries, resolved always entries and errors.
 */
export declare function collectRuleSources(
  root: string,
  config?: Partial<RulesConfigResult> | Record<string, unknown>,
  options?: CollectRulesOptions,
): CollectRuleSourcesResult;

/**
 * 扫描配置的索引文档（不含 inline 源正文）。
 * @en Scan indexed documents from configured sources (excluding inline source bodies).
 */
export declare function collectRules(
  root: string,
  options?: CollectRulesOptions,
): CollectRulesResult;

/**
 * 按 `uilo.config.ts > .mjs > .js > .json` 读取并规范化 `rules` 段。
 * @en Read and normalize the `rules` section from `uilo.config.ts > .mjs > .js > .json`.
 */
export declare function readRulesConfig(root: string): RulesConfigResult;

/**
 * 校验配置、sources、frontmatter、重复与正文体积。
 * @en Validate config, sources, frontmatter, duplicates and body size.
 */
export declare function validateRules(root: string): ValidateRulesResult;

/**
 * 生成规则文档全文（必读门禁、inline 源正文与按需索引）。
 * @en Compose rule document content: gate, inline source bodies and on-demand index.
 */
export declare function composeAgents(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult | Record<string, unknown>,
  options?: ComposeAgentsOptions,
): string;

/**
 * 计算规则文档不含按需索引时的字节数。
 * @en Compute rule document byte size without the on-demand index.
 */
export declare function agentsBodyBytes(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult | Record<string, unknown>,
): number;

/**
 * 返回规则文档正文超限错误；未超限时返回 null。
 * @en Return the rule document body limit error, or null when within budget.
 */
export declare function ruleBodyLimitError(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult | Record<string, unknown>,
  inlineBlocks?: InlineSourceBlock[],
): string | null;

/**
 * 读取配置的规则文档输出目标；未配置时回退 `AGENTS.md`。
 * @en Get configured rule document outputs, falling back to `AGENTS.md`.
 */
export declare function ruleOutputFiles(config: RulesConfigResult): RuleDocumentTarget[];

/**
 * 按配置构建规则文档（AGENTS.md / CLAUDE.md），原子写入变化文件。
 * @en Build rule documents (AGENTS.md / CLAUDE.md) from config and atomically write changed files.
 */
export declare function buildRuleDocuments(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult | Record<string, unknown>,
  options?: BuildRuleDocumentsOptions,
): RuleDocumentChange[];

/**
 * 原子写入 AGENTS.md 索引文件并返回目标路径。
 * @en Atomically write the AGENTS.md index file and return the target path.
 */
export declare function writeAgentsIndex(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult | Record<string, unknown>,
  file?: string,
): string;
