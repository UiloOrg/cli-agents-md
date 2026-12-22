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

/** 规则文档输出目标。 @en Supported rule document output targets. */
export type RuleDocumentTarget = 'AGENTS.md' | 'CLAUDE.md';

/** 规则 Skill 分组配置。 @en Rule skill group configuration. */
export interface RuleSkillGroup {
  /** 分组名。 @en Group name. */
  name: string;
  /** 仓库根相对正向 glob；命中目录时读取该目录根 SKILL.md。 @en Root-relative positive glob; directory matches read the directory's root SKILL.md. */
  glob: string;
  /** 仓库根相对排除 glob。 @en Root-relative exclusion globs. */
  exclude?: string | string[];
}

/** Skill 配置项：分组对象或 glob 字符串简写。 @en Skill config item: group object or glob shorthand. */
export type RuleSkillSource = RuleSkillGroup | string;

/** 规范化后的 Skill 分组配置。 @en Normalized skill group configuration. */
export interface NormalizedSkillGroup {
  /** 分组名。 @en Group name. */
  name: string;
  /** 规范化后的仓库根相对正向 glob。 @en Normalized root-relative positive glob. */
  glob: string;
  /** 规范化后的仓库根相对排除 glob 列表。 @en Normalized root-relative exclusion globs. */
  exclude: string[];
}

/** `uilo.config.*` 的 `rules` 段读取结果（兼容旧 `rules.config.*`）。 @en Result of reading the `rules` section of `uilo.config.*` (with legacy `rules.config.*` fallback). */
export interface RulesConfigResult {
  /** always 规则 ID。 @en always rule IDs. */
  always: string[];
  /** resident 规则 ID。 @en resident rule IDs. */
  resident: string[];
  /** 构建输出的规则文档；省略时默认 `['AGENTS.md']`。 @en Rule documents to build; defaults to `['AGENTS.md']`. */
  outputs: RuleDocumentTarget[];
  /** 规范化后的 Skill glob 分组。 @en Normalized skill glob groups. */
  skills: NormalizedSkillGroup[];
  /** 配置加载或校验错误；成功为 null。 @en Config load or validation error; null on success. */
  error: string | null;
}

/** 单个 Skill 条目摘要。 @en Single skill entry summary. */
export interface SkillEntry {
  /** Agent Skills name。 @en Agent Skills name. */
  name?: string;
  /** 触发说明。 @en Trigger description. */
  description?: string;
  /** 相对仓库根目录的 SKILL.md 路径。 @en SKILL.md path relative to the repository root. */
  path: string;
  /** 相对所属分组基准目录的 SKILL.md 入口。 @en SKILL.md entry relative to the group base directory. */
  entry: string;
}

/** Skill glob 分组结果。 @en Skill glob group result. */
export interface SkillGroup {
  /** 分组名。 @en Group name. */
  name: string;
  /** 规范化 glob。 @en Normalized glob. */
  glob: string;
  /** 统一绝对基准目录。 @en Unified absolute base directory. */
  baseDir: string;
  /** 按 name / 路径稳定排序的 Skill。 @en Skills sorted by name / path. */
  skills: SkillEntry[];
}

/** Skill 收集结果。 @en Skill collection result. */
export interface CollectSkillsResult {
  /** 按配置顺序返回的有效分组。 @en Valid groups in configured order. */
  groups: SkillGroup[];
  /** 配置、glob 匹配与元数据校验错误。 @en Config, glob match and metadata validation errors. */
  errors: string[];
}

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

/** 支持的规则文档文件名。 @en Supported rule document file names. */
export declare const RULE_DOCUMENT_FILES: readonly RuleDocumentTarget[];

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

/** 生成规则文档选项。 @en Options for composing rule documents. */
export interface ComposeAgentsOptions {
  /** 是否包含按需规则索引与 Skill 索引，默认 true。 @en Whether to include on-demand rule and skill indexes, defaults to true. */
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
 * 校验 frontmatter 规范、重复 id/name、规则配置与规则文档体积上限。
 * @en Validate frontmatter rules, duplicate ids/names, config and rule document size limit.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @param options 校验选项。 @paramEn options Validation options.
 * @returns 错误列表与规则。 @returnsEn Errors and collected rules.
 */
export declare function validateRules(
  root: string,
  options?: ValidateRulesOptions,
): ValidateRulesResult;

/**
 * 生成规则文档全文（必读门禁、项目规则、常驻正文、本地规则与按需索引）。
 * @en Compose rule document content: gate, project rules, resident rules, local rules and on-demand index.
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
 * 计算规则文档不含按需索引时的字节数。
 * @en Compute rule document byte size without the on-demand index.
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
 * 读取配置的规则文档输出目标；未配置时回退 `AGENTS.md`。
 * @en Get configured rule document outputs, falling back to `AGENTS.md`.
 * @param config 规范化配置。 @paramEn config Normalized config.
 * @returns 输出文件名列表。 @returnsEn Output file names.
 */
export declare function ruleOutputFiles(config: RulesConfigResult): RuleDocumentTarget[];

/**
 * 按配置的 glob 分组收集已有 SKILL.md 元数据与统一绝对基准目录（不复制、不内联）。
 * @en Collect existing SKILL.md metadata and unified absolute base directories by configured glob groups (no copying or inlining).
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @param config 规则配置。 @paramEn config Rules config.
 * @returns 分组结果与校验错误。 @returnsEn Grouped results and validation errors.
 */
export declare function collectSkills(
  root: string,
  config?: Partial<RulesConfigResult>,
): CollectSkillsResult;

/**
 * 按配置构建规则文档（AGENTS.md / CLAUDE.md），原子写入变化文件。
 * @en Build rule documents (AGENTS.md / CLAUDE.md) from config and atomically write changed files.
 * @param root 仓库根目录。 @paramEn root Repository root.
 * @param rules 已收集规则。 @paramEn rules Collected rules.
 * @param config 规范化配置。 @paramEn config Normalized config.
 * @param options 构建选项。 @paramEn options Build options.
 * @returns 变化文件列表；dry-run 时不写盘。 @returnsEn Changed files; no writes in dry-run.
 */
export declare function buildRuleDocuments(
  root: string,
  rules: RuleEntry[],
  config: RulesConfigResult,
  options?: BuildRuleDocumentsOptions,
): RuleDocumentChange[];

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
