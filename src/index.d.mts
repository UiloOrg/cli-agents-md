/** 规则文件作用域。 @en Rule file scope. */
export type RuleScope = 'public' | 'project' | 'local';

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
  /** 规则扩展元数据。 @en Extended rule metadata. */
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

/** 规则条目摘要。 @en Rule entry summary. */
export interface RuleEntry {
  /** 规则 ID（相对规则目录、去掉 `.md`）。 @en Rule ID (relative to the rules directory without `.md`). */
  id: string;
  /** Agent Skills name。 @en Agent Skills name. */
  name?: string;
  /** 规则用途说明。 @en Rule description. */
  description?: string;
  /** 文件标题。 @en File title. */
  title: string;
  /** 规则作用域。 @en Rule scope. */
  scope: RuleScope;
  /** 相对仓库根目录的路径。 @en Path relative to the repository root. */
  path: string;
}

/** 收集规则选项。 @en Options for collecting rules. */
export interface CollectRulesOptions {
  /** 索引缓存目录，默认 `.kilo/state`。 @en Index cache directory, defaults to `.kilo/state`. */
  stateDir?: string;
  /** 是否包含 `docs/agents.local` 本地规则，默认 true。 @en Whether to include local rules under `docs/agents.local`, defaults to true. */
  includeLocal?: boolean;
  /** 是否读写索缓存，默认 true。 @en Whether to read and write the index cache, defaults to true. */
  useCache?: boolean;
}

/** 收集规则结果。 @en Rule collection result. */
export interface CollectRulesResult {
  /** 已解析规则。 @en Parsed rules. */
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

/** `uilo.config.*` 的 `rules` 段读取结果（兼容旧 `rules.config.*`）。 @en Result of reading the `rules` section of `uilo.config.*` (with legacy `rules.config.*` fallback). */
export interface RulesConfigResult {
  /** always 规则 ID。 @en always rule IDs. */
  always: string[];
  /** resident 规则 ID。 @en resident rule IDs. */
  resident: string[];
  /** 配置加载错误；成功为 null。 @en Config load error; null on success. */
  error: string | null;
}

/** 校验规则选项。 @en Options for validating rules. */
export interface ValidateRulesOptions {
  /** 索引缓存目录，默认 `.kilo/state`。 @en Index cache directory, defaults to `.kilo/state`. */
  stateDir?: string;
  /** 是否包含本地规则，默认 true。 @en Whether to include local rules, defaults to true. */
  includeLocal?: boolean;
}

/** 校验规则结果。 @en Rule validation result. */
export interface ValidateRulesResult {
  /** 校验错误列表。 @en Validation errors. */
  errors: string[];
  /** 已收集规则。 @en Collected rules. */
  rules: RuleEntry[];
}

/** 生成 AGENTS.md 选项。 @en Options for composing AGENTS.md. */
export interface ComposeAgentsOptions {
  /** 是否包含按需规则索引，默认 true。 @en Whether to include the on-demand rule index, defaults to true. */
  withIndex?: boolean;
}

/** 内置规则主题目录名。 @en Built-in rule theme directory names. */
export declare const RULE_THEME_NAMES: readonly string[];

/**
 * 解析 `---` frontmatter；缺失时返回 null。
 * @en Parse `---` frontmatter; return null when absent.
 * @param text 文件全文。 @paramEn text Full file text.
 * @returns 解析结果或 null。 @returnsEn Parsed result or null.
 */
export declare function parseFrontmatter(text: string): ParsedFrontmatter | null;

/**
 * 判断目录是否为规则源仓库（`package.json` name 为 agent-rules）。
 * @en Check whether the directory is the rules source repository.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @returns 是否为规则源仓库。 @returnsEn Whether it is the rules source repo.
 */
export declare function isRulesRepo(root: string): boolean;

/**
 * 扫描 public / project / local 三层规则并读取 frontmatter。
 * @en Scan public / project / local rule layers and read frontmatter.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @param options 收集选项。 @paramEn options Collection options.
 * @returns 规则、缺失文件与统计。 @returnsEn Rules, missing files and stats.
 */
export declare function collectRules(
  root: string,
  options?: CollectRulesOptions,
): CollectRulesResult;

/**
 * 按 `uilo.config.ts > .mjs > .js > .json` 读取并规范化 `rules` 段，兼容旧 `rules.config.*`。
 * @en Read and normalize the `rules` section from `uilo.config.ts > .mjs > .js > .json`, with legacy `rules.config.*` fallback.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @returns 规范化配置与加载错误。 @returnsEn Normalized config and load error.
 */
export declare function readRulesConfig(root: string): RulesConfigResult;

/**
 * 校验 frontmatter 规范、重复 id/name、规则配置与 AGENTS.md 体积上限。
 * @en Validate frontmatter rules, duplicate ids/names, config and AGENTS.md size limit.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @param options 校验选项。 @paramEn options Validation options.
 * @returns 错误列表与规则。 @returnsEn Errors and collected rules.
 */
export declare function validateRules(
  root: string,
  options?: ValidateRulesOptions,
): ValidateRulesResult;

/**
 * 生成 AGENTS.md 全文（必读门禁、项目规则、常驻正文、本地规则与按需索引）。
 * @en Compose AGENTS.md content: gate, project rules, resident rules, local rules and on-demand index.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @param rules 已收集规则。 @paramEn rules Collected rules.
 * @param config 规范化配置。 @paramEn config Normalized config.
 * @param options 生成选项。 @paramEn options Composition options.
 * @returns Markdown 全文。 @returnsEn Composed Markdown text.
 */
export declare function composeAgents(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult,
  options?: ComposeAgentsOptions,
): string;

/**
 * 计算 AGENTS.md 不含按需索引时的字节数。
 * @en Compute AGENTS.md byte size without the on-demand index.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @param rules 已收集规则。 @paramEn rules Collected rules.
 * @param config 规范化配置。 @paramEn config Normalized config.
 * @returns UTF-8 字节数。 @returnsEn UTF-8 byte size.
 */
export declare function agentsBodyBytes(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult,
): number;

/**
 * 原子写入 AGENTS.md 索引文件并返回目标路径。
 * @en Atomically write the AGENTS.md index file and return the target path.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @param rules 已收集规则。 @paramEn rules Collected rules.
 * @param config 规范化配置。 @paramEn config Normalized config.
 * @param file 目标文件，默认 `AGENTS.md`。 @paramEn file Target file, defaults to `AGENTS.md`.
 * @returns 目标文件绝对路径。 @returnsEn Absolute target file path.
 */
export declare function writeAgentsIndex(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult,
  file?: string,
): string;
