import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { loadUiloConfig } from '@uilo/config/docs';
import { defaultRules, defaultRulesRepo } from '@uilo/config/rules';

export const RULE_THEME_NAMES = [
  'core',
  'testing',
  'frontend',
  'security',
  'identity',
  'release',
  'desktop',
  'api',
  'workspace',
];

export const DEFAULT_RULE_LIMIT = 16 * 1024;
export const DEFAULT_TOTAL_LIMIT = 32 * 1024;
export const DEFAULT_INDEX_LIMIT = 120;
export const RULE_SOURCE_KINDS = ['rule', 'reference', 'runbook', 'record'];
export const DEFAULT_PURITY_PATTERNS = [
  ['最后更新', /最后更新/],
  ['日期', /\b20\d{2}[-/年]\d{1,2}[-/月]\d{1,2}/],
  ['当前实现', /当前实现/],
  ['已实施', /已实施/],
  ['待实现', /待实现/],
  ['待办', /待办/],
  ['未接入', /未接入/],
  ['人工占位', /人工占位/],
];

const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.vitepress',
  '.turbo',
]);
const SKIPPED_GLOB_SEGMENTS = new Set([...SKIP_DIRS, 'templates', '.cache']);
const SKILL_FIELDS = new Set(['name', 'description', 'license', 'compatibility', 'metadata']);
const GLOB_MAGIC = /[*?[\]{}()]/;

const hashText = (text) => crypto.createHash('sha256').update(text).digest('hex');
const stripQuotes = (value) => value.replace(/^["']|["']$/g, '');

const parseValue = (raw) => {
  const value = raw.trim();
  if (value.startsWith('[') && value.endsWith(']')) {
    return value
      .slice(1, -1)
      .split(',')
      .map((item) => stripQuotes(item.trim()))
      .filter(Boolean);
  }
  if (value === 'true') return true;
  if (value === 'false') return false;
  return stripQuotes(value);
};

const parseMetaLine = (meta, line, nested) => {
  if (!line.trim() || line.trim().startsWith('#')) return nested;
  if (/^\s+/.test(line)) {
    if (!nested) return nested;
    const at = line.indexOf(':');
    if (at >= 0) nested[line.slice(0, at).trim()] = parseValue(line.slice(at + 1));
    return nested;
  }
  const at = line.indexOf(':');
  if (at < 0) return nested;
  const key = line.slice(0, at).trim();
  const raw = line.slice(at + 1).trim();
  if (!raw) {
    const next = {};
    meta[key] = next;
    return next;
  }
  meta[key] = parseValue(raw);
  return null;
};

export function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n)?/);
  if (!match) return null;
  const meta = {};
  let nested = null;
  for (const line of match[1].split(/\r?\n/)) {
    nested = parseMetaLine(meta, line, nested);
  }
  return { meta, body: text.slice(match[0].length), hash: hashText(text) };
}

const statSafe = (target) => {
  try {
    return fs.statSync(target);
  } catch {
    return null;
  }
};

const absoluteRoot = (root) => {
  const abs = path.resolve(root);
  try {
    return fs.realpathSync(abs);
  } catch {
    return abs;
  }
};

export const isRulesRepo = (root) => {
  try {
    return (
      JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).name === 'agent-rules'
    );
  } catch {
    return false;
  }
};

const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
};

const loadCache = (stateDir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(stateDir, 'rules-index.json'), 'utf8'));
  } catch {
    return { files: {} };
  }
};

const readEntry = (file, cached) => {
  const stat = fs.statSync(file);
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) {
    return { entry: cached, parsed: false };
  }
  const text = fs.readFileSync(file, 'utf8');
  const parsed = parseFrontmatter(text);
  return {
    entry: {
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      hash: parsed?.hash ?? hashText(text),
      meta: parsed?.meta ?? null,
    },
    parsed: true,
  };
};

export const RULE_DOCUMENT_FILES = ['AGENTS.md', 'CLAUDE.md'];

const normalizeGlobPattern = (value) => value.trim().replaceAll('\\', '/').replace(/^\.\//, '');
const isAbsoluteLike = (pattern) => path.posix.isAbsolute(pattern) || /^[A-Za-z]:\//.test(pattern);
const hasParentSegment = (pattern) => pattern.split('/').includes('..');
const isSafePatternText = (pattern) =>
  Boolean(pattern) &&
  !pattern.startsWith('!') &&
  !pattern.startsWith('~') &&
  !hasParentSegment(pattern);

const patternToRelative = (rootAbs, raw, errors, label) => {
  const pattern = normalizeGlobPattern(raw);
  if (!isSafePatternText(pattern)) {
    errors.push(`${label} 必须是仓库内相对或绝对 glob 路径`);
    return null;
  }
  if (!isAbsoluteLike(pattern)) return pattern;
  const segments = pattern.split('/');
  const magicIndex = segments.findIndex((segment) => GLOB_MAGIC.test(segment));
  const prefixSegments = magicIndex >= 0 ? segments.slice(0, magicIndex) : segments;
  const prefix = path.resolve(prefixSegments.join('/') || '/');
  const relPrefix = path.relative(rootAbs, prefix);
  if (!relPrefix || relPrefix.startsWith('..') || path.isAbsolute(relPrefix)) {
    errors.push(`${label} 越出仓库根目录：${raw}`);
    return null;
  }
  const base = relPrefix.split(path.sep).join('/');
  const rest = magicIndex >= 0 ? segments.slice(magicIndex).join('/') : '';
  return normalizeGlobPattern([base, rest].filter(Boolean).join('/'));
};

const cloneDefaultSource = (source) => ({
  ...source,
  ...(Array.isArray(source.glob) ? { glob: [...source.glob] } : {}),
  ...(Array.isArray(source.exclude) ? { exclude: [...source.exclude] } : {}),
  ...(Array.isArray(source.inline) ? { inline: [...source.inline] } : {}),
  ...(source.custom && typeof source.custom === 'object' ? { custom: { ...source.custom } } : {}),
  ...(source.index ? { index: source.index } : {}),
});

const defaultRuleSources = (root) => {
  const defaults = isRulesRepo(root) ? defaultRulesRepo : defaultRules;
  return defaults.sources.map(cloneDefaultSource);
};

const normalizeSourcesConfig = (rawSources, rootAbs, errors) => {
  if (rawSources === undefined)
    return normalizeSourcesConfig(defaultRuleSources(rootAbs), rootAbs, errors);
  if (!Array.isArray(rawSources)) {
    errors.push('uilo.config rules.sources 必须是数组');
    return [];
  }
  const names = new Set();
  const sources = [];
  rawSources.forEach((item, index) => {
    const prefix = `uilo.config rules.sources[${index}]`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`${prefix} 必须是 { name, desc?, glob, exclude?, inline?, custom? } 对象`);
      return;
    }
    const before = errors.length;
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    if (!name) errors.push(`${prefix}.name 必须是非空字符串`);
    else if (names.has(name)) errors.push(`${prefix}.name 重复：${name}`);
    if (name) names.add(name);

    let desc;
    if (item.desc !== undefined) {
      if (typeof item.desc !== 'string' || !item.desc.trim()) {
        errors.push(`${prefix}.desc 必须是非空字符串`);
      } else {
        desc = item.desc.trim();
      }
    }

    let kind = 'rule';
    if (item.kind !== undefined) {
      if (typeof item.kind !== 'string' || !RULE_SOURCE_KINDS.includes(item.kind)) {
        errors.push(`${prefix}.kind 只支持 ${RULE_SOURCE_KINDS.join('、')}`);
      } else {
        kind = item.kind;
      }
    }

    let indexPath;
    if (item.index !== undefined) {
      if (typeof item.index !== 'string' || !item.index.trim()) {
        errors.push(`${prefix}.index 必须是非空相对路径字符串`);
      } else {
        const normalizedIndex = normalizeGlobPattern(item.index);
        const indexSegments = normalizedIndex.split('/');
        if (
          !normalizedIndex.endsWith('.md') ||
          normalizedIndex.startsWith('/') ||
          isAbsoluteLike(normalizedIndex) ||
          indexSegments.includes('..') ||
          GLOB_MAGIC.test(normalizedIndex)
        ) {
          errors.push(`${prefix}.index 必须是仓库内 .md 相对路径（不含通配符/..）`);
        } else {
          indexPath = normalizedIndex;
        }
      }
    }

    let inline = false;
    if (item.optional !== undefined && typeof item.optional !== 'boolean') {
      errors.push(`${prefix}.optional 必须是布尔值`);
    }
    if (item.inline !== undefined) {
      if (typeof item.inline === 'boolean') {
        inline = item.inline;
      } else if (
        Array.isArray(item.inline) &&
        item.inline.length > 0 &&
        item.inline.every((selector) => typeof selector === 'string')
      ) {
        const selectors = item.inline.map((selector) => selector.trim());
        if (selectors.some((selector) => !isSafePatternText(selector))) {
          errors.push(`${prefix}.inline 选择器必须是仓库内 glob、路径或文档 ID`);
        } else {
          inline = selectors;
        }
      } else {
        errors.push(`${prefix}.inline 必须是布尔值或非空选择器字符串数组`);
      }
    }

    let custom = false;
    let customTarget;
    if (item.custom !== undefined) {
      if (typeof item.custom === 'boolean') {
        if (item.custom) {
          custom = true;
          customTarget = '公共规则';
        }
      } else if (item.custom && typeof item.custom === 'object' && !Array.isArray(item.custom)) {
        const unknownKeys = Object.keys(item.custom).filter((key) => key !== 'target');
        if (unknownKeys.length > 0) {
          errors.push(`${prefix}.custom 仅支持 target 字段`);
        } else if (
          item.custom.target !== undefined &&
          (typeof item.custom.target !== 'string' || !item.custom.target.trim())
        ) {
          errors.push(`${prefix}.custom.target 必须是非空字符串`);
        } else {
          custom = true;
          customTarget = item.custom.target?.trim() || '公共规则';
        }
      } else {
        errors.push(`${prefix}.custom 必须是布尔值或 { target?: string } 对象`);
      }
      if (custom && item.inline !== undefined && item.inline !== false) {
        errors.push(`${prefix}.custom 不能与 inline 同时使用`);
      }
    }
    if (kind !== 'rule') {
      if (inline !== false) errors.push(`${prefix}.inline 仅规则源可用`);
      if (custom) errors.push(`${prefix}.custom 仅规则源可用`);
      if (!desc) errors.push(`${prefix}.desc 非规则源必须提供触发说明`);
      if (!indexPath) errors.push(`${prefix}.index 非规则源必须提供生成索引路径`);
    } else if (item.index !== undefined) {
      errors.push(`${prefix}.index 仅非规则源可用`);
    }

    let rawGlobs;
    if (typeof item.glob === 'string') rawGlobs = [item.glob];
    else if (
      Array.isArray(item.glob) &&
      item.glob.length > 0 &&
      item.glob.every((value) => typeof value === 'string')
    ) {
      rawGlobs = item.glob;
    } else {
      errors.push(`${prefix}.glob 必须是非空字符串或字符串数组`);
      rawGlobs = [];
    }
    const glob = rawGlobs
      .map((pattern, globIndex) =>
        patternToRelative(
          rootAbs,
          pattern,
          errors,
          `${prefix}.glob${rawGlobs.length > 1 ? `[${globIndex}]` : ''}`,
        ),
      )
      .filter(Boolean);

    let rawExclude;
    if (item.exclude === undefined) rawExclude = [];
    else if (typeof item.exclude === 'string') rawExclude = [item.exclude];
    else if (
      Array.isArray(item.exclude) &&
      item.exclude.every((value) => typeof value === 'string')
    ) {
      rawExclude = item.exclude;
    } else {
      errors.push(`${prefix}.exclude 必须是 glob 字符串或字符串数组`);
      rawExclude = [];
    }
    const exclude = rawExclude
      .map((pattern, excludeIndex) =>
        patternToRelative(
          rootAbs,
          pattern,
          errors,
          `${prefix}.exclude${rawExclude.length > 1 ? `[${excludeIndex}]` : ''}`,
        ),
      )
      .filter(Boolean);
    if (inline !== true) {
      for (const pattern of glob) {
        if (!GLOB_MAGIC.test(pattern)) {
          errors.push(`${prefix}.glob 非 inline 源的 glob 必须包含通配符：${pattern}`);
        }
      }
    }

    if (errors.length === before && name && glob.length > 0) {
      sources.push({
        name,
        ...(desc !== undefined ? { desc } : {}),
        glob,
        exclude,
        inline,
        custom,
        ...(custom ? { customTarget } : {}),
        optional: item.optional === true,
        ...(kind !== 'rule' ? { kind, index: indexPath } : {}),
      });
    }
  });
  return sources;
};

const RULE_CONFIG_KEYS = new Set([
  'always',
  'outputs',
  'sources',
  'limit',
  'totalLimit',
  'indexLimit',
  'purity',
]);

const normalizeRulesConfig = (raw, root) => {
  const rootAbs = absoluteRoot(root);
  const errors = [];
  for (const key of Object.keys(raw ?? {})) {
    if (!RULE_CONFIG_KEYS.has(key)) errors.push(`uilo.config rules.${key} 不支持`);
  }
  let limit = DEFAULT_RULE_LIMIT;
  if (raw?.limit !== undefined) {
    if (!Number.isInteger(raw.limit) || raw.limit <= 0) {
      errors.push('uilo.config rules.limit 必须是正整数（字节）');
    } else {
      limit = raw.limit;
    }
  }
  let totalLimit = DEFAULT_TOTAL_LIMIT;
  if (raw?.totalLimit !== undefined) {
    if (!Number.isInteger(raw.totalLimit) || raw.totalLimit <= 0) {
      errors.push('uilo.config rules.totalLimit 必须是正整数（字节）');
    } else {
      totalLimit = raw.totalLimit;
    }
  }
  let indexLimit = DEFAULT_INDEX_LIMIT;
  if (raw?.indexLimit !== undefined) {
    if (!Number.isInteger(raw.indexLimit) || raw.indexLimit <= 0) {
      errors.push('uilo.config rules.indexLimit 必须是正整数');
    } else {
      indexLimit = raw.indexLimit;
    }
  }
  let purity = false;
  if (raw?.purity !== undefined) {
    if (typeof raw.purity !== 'boolean') errors.push('uilo.config rules.purity 必须是布尔值');
    else purity = raw.purity;
  }
  const outputs = raw?.outputs;
  let outputFiles = ['AGENTS.md'];
  if (outputs !== undefined) {
    if (!Array.isArray(outputs) || outputs.length === 0) {
      errors.push('uilo.config rules.outputs 必须是非空数组');
    } else if (!outputs.every((item) => RULE_DOCUMENT_FILES.includes(item))) {
      errors.push(`uilo.config rules.outputs 只支持 ${RULE_DOCUMENT_FILES.join('、')}`);
    } else if (new Set(outputs).size !== outputs.length) {
      errors.push('uilo.config rules.outputs 不能重复');
    } else {
      outputFiles = outputs;
    }
  }
  if (raw?.always !== undefined && !Array.isArray(raw.always)) {
    errors.push('uilo.config rules.always 必须是字符串数组');
  }
  const always = Array.isArray(raw?.always)
    ? raw.always
        .filter((item) => typeof item === 'string' && item.trim())
        .map((item) => item.trim())
    : [];
  const sources = normalizeSourcesConfig(raw?.sources, rootAbs, errors);
  return {
    always,
    outputs: outputFiles,
    sources,
    limit,
    totalLimit,
    indexLimit,
    purity,
    error: errors.length > 0 ? errors.join('\n') : null,
  };
};

const normalizeConfigInput = (root, config) => {
  if (
    config &&
    typeof config === 'object' &&
    config.error !== undefined &&
    Array.isArray(config.sources) &&
    Array.isArray(config.always) &&
    Array.isArray(config.outputs)
  ) {
    return config;
  }
  return normalizeRulesConfig(config ?? {}, root);
};

export const readRulesConfig = (root) => {
  const loaded = loadUiloConfig(root, { fresh: true });
  if (loaded.error) {
    return {
      always: [],
      outputs: ['AGENTS.md'],
      sources: [],
      limit: DEFAULT_RULE_LIMIT,
      totalLimit: DEFAULT_TOTAL_LIMIT,
      indexLimit: DEFAULT_INDEX_LIMIT,
      purity: false,
      error: loaded.error,
    };
  }
  return normalizeRulesConfig(loaded.config?.rules ?? {}, root);
};

export const ruleOutputFiles = (config) =>
  Array.isArray(config?.outputs) && config.outputs.length > 0 ? config.outputs : ['AGENTS.md'];

const validateShape = (entry, errors) => {
  if (entry.name === undefined || entry.name === '') errors.push(`${entry.path}: 缺少 name`);
  if (entry.description === undefined || entry.description === '') {
    errors.push(`${entry.path}: 缺少 description`);
  }
  if (entry.name && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(entry.name))) {
    errors.push(`${entry.path}: name 必须是小写 kebab-case`);
  }
  if (entry.name && String(entry.name).length > 64) {
    errors.push(`${entry.path}: name 超过 64 字`);
  }
  if (entry.description && String(entry.description).length > 1024) {
    errors.push(`${entry.path}: description 超过 1024 字`);
  }
};

const NON_RULE_META_FIELDS = new Set([
  'relatedRules',
  'questions',
  'keywords',
  'updated',
  'source',
  'verify',
]);

const validateTopLevel = (meta, entry, errors, kind = 'rule') => {
  for (const key of Object.keys(meta)) {
    if (!SKILL_FIELDS.has(key) && !(kind !== 'rule' && NON_RULE_META_FIELDS.has(key))) {
      errors.push(`${entry.path}: 顶层字段 ${key} 不在 Agent Skills 规范内（应放入 metadata）`);
    }
  }
};

const parseTextList = (value) => {
  if (value === undefined || value === null || value === '') return [];
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return [String(value).trim()].filter(Boolean);
};

const renderInlineMeta = (parsed, rel) => {
  const meta = parsed.meta;
  const description = String(meta.description ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const body = (parsed.body ?? '').trim();
  if (!description) return body;
  const note = `> 文档 \`${meta.name || rel}\` — ${description}`;
  const [title, ...rest] = body.split('\n');
  if (title?.startsWith('# ')) return [title, '', note, ...rest].join('\n');
  return body ? `${note}\n\n${body}` : note;
};

const isExcludedPath = (rel, patterns) => {
  if (patterns.length === 0) return false;
  let current = '';
  for (const part of rel.split('/')) {
    current = current ? `${current}/${part}` : part;
    if (patterns.some((pattern) => path.posix.matchesGlob(current, pattern))) return true;
  }
  return false;
};

const isSkippedPath = (rel) => rel.split('/').some((segment) => SKIPPED_GLOB_SEGMENTS.has(segment));

const patternBaseDir = (rootAbs, pattern) => {
  const segments = pattern.split('/').filter(Boolean);
  const magicIndex = segments.findIndex((segment) => GLOB_MAGIC.test(segment));
  if (magicIndex < 0) return null;
  return path.resolve(rootAbs, ...segments.slice(0, magicIndex));
};

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const segmentMatcher = (segment) => {
  let pattern = '^';
  let captures = 0;
  for (let index = 0; index < segment.length; index += 1) {
    const char = segment[index];
    if (char === '*') {
      pattern += '([^/]*)';
      captures += 1;
    } else if (char === '?') {
      pattern += '([^/])';
      captures += 1;
    } else if (char === '{') {
      const close = segment.indexOf('}', index + 1);
      if (close >= 0) {
        const options = segment
          .slice(index + 1, close)
          .split(',')
          .map((item) => escapeRegExp(item));
        pattern += `(?:${options.join('|')})`;
        index = close;
      } else {
        pattern += '\\{';
      }
    } else {
      pattern += escapeRegExp(char);
    }
  }
  pattern += '$';
  return { regex: new RegExp(pattern), captures };
};

const matchGlobCaptureList = (pattern, rel) => {
  const patternSegments = pattern.split('/').filter(Boolean);
  const pathSegments = rel.split('/').filter(Boolean);
  const walk = (patternIndex, pathIndex, captures) => {
    if (patternIndex === patternSegments.length) {
      return pathIndex === pathSegments.length ? captures : null;
    }
    const segment = patternSegments[patternIndex];
    if (segment === '**') {
      for (let end = pathIndex; end <= pathSegments.length; end += 1) {
        const parts = pathSegments.slice(pathIndex, end);
        const next = parts.length > 0 ? [...captures, parts.join('/')] : captures;
        const result = walk(patternIndex + 1, end, next);
        if (result) return result;
      }
      return null;
    }
    if (pathIndex >= pathSegments.length) return null;
    const matcher = segmentMatcher(segment);
    const matched = matcher.regex.exec(pathSegments[pathIndex]);
    if (!matched) return null;
    const next = [...captures];
    for (let index = 1; index <= matcher.captures; index += 1) {
      if (matched[index]) next.push(matched[index]);
    }
    return walk(patternIndex + 1, pathIndex + 1, next);
  };
  return walk(0, 0, []);
};

const matchGlobCaptures = (pattern, rel) => {
  const captures = matchGlobCaptureList(pattern, rel);
  if (!captures) return null;
  return captures.join('/').replace(/\.md$/, '');
};

const scanGlobMatches = (rootAbs, pattern, excluded) => {
  const matched = new Map();
  const segments = pattern.split('/').filter(Boolean);
  const magicIndex = segments.findIndex((segment) => GLOB_MAGIC.test(segment));
  const addFile = (abs) => {
    const rel = path.relative(rootAbs, abs).split(path.sep).join('/');
    if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return;
    if (isSkippedPath(rel) || isExcludedPath(rel, excluded)) return;
    if (!rel.endsWith('.md')) return;
    if (!matchGlobCaptureList(pattern, rel)) return;
    matched.set(rel, pattern);
  };
  if (magicIndex < 0) {
    const abs = path.resolve(rootAbs, pattern);
    const stat = statSafe(abs);
    if (stat?.isFile()) addFile(abs);
    return matched;
  }
  const startDir = path.resolve(rootAbs, ...segments.slice(0, magicIndex));
  if (!statSafe(startDir)?.isDirectory()) return matched;
  const seen = new Set();
  const walkDir = (dirAbs) => {
    let real;
    try {
      real = fs.realpathSync(dirAbs);
    } catch {
      return;
    }
    if (seen.has(real)) return;
    seen.add(real);
    let entries;
    try {
      entries = fs.readdirSync(dirAbs, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (SKIPPED_GLOB_SEGMENTS.has(entry.name)) continue;
      const abs = path.join(dirAbs, entry.name);
      const stat = statSafe(abs);
      if (!stat) continue;
      if (stat.isDirectory()) {
        walkDir(abs);
        continue;
      }
      if (stat.isFile()) addFile(abs);
    }
  };
  walkDir(startDir);
  return matched;
};

const normalizeRepoPathSelector = (rootAbs, raw, errors, label) => {
  const normalized = path.isAbsolute(raw)
    ? path.resolve(raw)
    : path.resolve(rootAbs, raw.replaceAll('\\', '/'));
  const rel = path.relative(rootAbs, normalized).split(path.sep).join('/');
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    errors.push(`${label} 路径越出仓库根目录：${raw}`);
    return null;
  }
  return rel;
};

const resolveInlineSelectors = ({ rootAbs, source, sourceIndex, sourceEntries, errors }) => {
  const selected = new Set();
  const label = `uilo.config rules.sources[${sourceIndex}]（${source.name}）.inline`;
  for (const raw of source.inline) {
    let matches = [];
    if (GLOB_MAGIC.test(raw)) {
      const pattern = patternToRelative(rootAbs, raw, errors, label);
      if (!pattern) continue;
      matches = sourceEntries.filter((entry) => matchGlobCaptureList(pattern, entry.path));
    } else if (/\.md$/i.test(raw)) {
      const rel = normalizeRepoPathSelector(rootAbs, raw, errors, label);
      if (!rel) continue;
      matches = sourceEntries.filter((entry) => entry.path === rel);
    } else {
      matches = sourceEntries.filter((entry) => entry.id === raw);
    }
    if (matches.length === 0) {
      errors.push(`${label} 未匹配任何文档：${raw}`);
      continue;
    }
    for (const entry of matches) selected.add(entry);
  }
  return selected;
};

const resolveAlways = (
  rootAbs,
  { always, entries, inlinePaths, errors, auxiliaryEntries = [] },
) => {
  const byPath = new Map(entries.map((entry) => [entry.path, entry]));
  const auxiliaryPaths = new Set(auxiliaryEntries.map((entry) => entry.path));
  const auxiliaryIds = new Set(auxiliaryEntries.map((entry) => entry.id));
  const resolved = [];
  const seen = new Set();
  const add = (entry) => {
    if (seen.has(entry.path)) return;
    seen.add(entry.path);
    resolved.push(entry);
  };

  for (const raw of always) {
    if (/\.md$/i.test(raw)) {
      const rel = normalizeRepoPathSelector(rootAbs, raw, errors, 'uilo.config rules.always');
      if (!rel) continue;
      if (inlinePaths.has(rel)) {
        errors.push(`uilo.config rules.always 文档已被 inline 内联：${rel}`);
        continue;
      }
      if (auxiliaryPaths.has(rel)) {
        errors.push(`uilo.config rules.always 只能选择规则文档：${rel}`);
        continue;
      }
      const entry = byPath.get(rel);
      if (entry) add(entry);
      continue;
    }
    if (auxiliaryIds.has(raw)) {
      errors.push(`uilo.config rules.always 只能选择规则文档：${raw}`);
      continue;
    }
    const matches = entries.filter((entry) => entry.id === raw);
    if (matches.some((entry) => inlinePaths.has(entry.path))) {
      errors.push(`uilo.config rules.always 选中文档已被 inline 内联：${raw}`);
      continue;
    }
    for (const entry of matches) add(entry);
  }
  return resolved;
};

export function collectRuleSources(root, rawConfig, options = {}) {
  const rootAbs = absoluteRoot(root);
  const config = normalizeConfigInput(rootAbs, rawConfig ?? {});
  const stateDir = options.stateDir ?? path.join(rootAbs, '.kilo/state');
  const useCache = options.useCache ?? true;
  const cache = useCache ? loadCache(stateDir) : { files: {} };
  const nextCache = { files: {} };
  const errors = config.error ? [config.error] : [];
  const missing = [];
  const inlineBlocksWithSource = [];
  const groups = [];
  const auxiliaryGroups = [];
  const customBindings = [];
  const stats = { parsedFiles: 0, totalFiles: 0 };
  if (config.error) {
    return {
      config,
      groups,
      auxiliaryGroups: [],
      inlineBlocks: [],
      entries: [],
      auxiliaryEntries: [],
      alwaysEntries: [],
      customBindings,
      missing,
      errors,
      stats,
    };
  }

  const generatedIndexPaths = new Set(
    config.sources
      .filter((source) => (source.kind ?? 'rule') !== 'rule' && source.index)
      .map((source) => source.index),
  );
  const plan = config.sources.map((source, sourceIndex) => {
    const matched = new Map();
    for (const pattern of source.glob) {
      for (const [rel, matchedPattern] of scanGlobMatches(rootAbs, pattern, source.exclude)) {
        if (generatedIndexPaths.has(rel)) continue;
        if (!matched.has(rel)) matched.set(rel, matchedPattern);
      }
    }
    return { source, sourceIndex, matched };
  });

  const inlinePaths = new Map();
  const seenNames = new Map();
  for (const { source, sourceIndex, matched } of plan) {
    if (source.inline !== true) continue;
    if ((source.kind ?? 'rule') !== 'rule') continue;
    if (matched.size === 0) {
      if (!source.optional) {
        errors.push(`uilo.config rules.sources[${sourceIndex}]（${source.name}）未匹配到任何文档`);
      }
      continue;
    }
    const files = [];
    for (const rel of [...matched.keys()].sort()) {
      if (inlinePaths.has(rel)) {
        errors.push(`文档被多个 inline 源重复命中：${rel}`);
        continue;
      }
      inlinePaths.set(rel, source.name);
      const absPath = path.resolve(rootAbs, rel);
      const raw = fs.readFileSync(absPath, 'utf8').trim();
      const parsed = parseFrontmatter(raw);
      if (!parsed) {
        files.push({ path: rel, absPath, content: raw });
        continue;
      }
      const meta = parsed.meta;
      validateShape({ path: rel, name: meta.name, description: meta.description }, errors);
      validateTopLevel(meta, { path: rel }, errors);
      if (meta.name && seenNames.has(meta.name)) {
        errors.push(`${rel}: name 重复（${meta.name}，已用于 ${seenNames.get(meta.name)}）`);
      } else if (meta.name) {
        seenNames.set(meta.name, rel);
      }
      files.push({ path: rel, absPath, content: renderInlineMeta(parsed, rel) });
    }
    if (files.length > 0) {
      inlineBlocksWithSource.push({
        sourceIndex,
        block: {
          name: source.name,
          ...(source.desc !== undefined ? { desc: source.desc } : {}),
          files,
        },
      });
    }
  }

  const indexedPaths = new Map();
  const ruleEntries = [];
  const auxiliaryEntries = [];
  for (const { source, sourceIndex, matched } of plan) {
    if (source.inline === true) continue;
    if (matched.size === 0) {
      if (!source.optional) {
        errors.push(`uilo.config rules.sources[${sourceIndex}]（${source.name}）未匹配到任何文档`);
      }
      continue;
    }
    let baseDir = null;
    let invalidBase = false;
    for (const pattern of source.glob) {
      const resolvedBase = patternBaseDir(rootAbs, pattern);
      if (!resolvedBase) {
        errors.push(
          `uilo.config rules.sources[${sourceIndex}]（${source.name}）非 inline 源的 glob 必须包含通配符：${pattern}`,
        );
        invalidBase = true;
        continue;
      }
      if (baseDir === null) baseDir = resolvedBase;
      else if (baseDir !== resolvedBase) {
        errors.push(
          `uilo.config rules.sources[${sourceIndex}]（${source.name}）多个 glob 必须共享同一基准目录`,
        );
        invalidBase = true;
        break;
      }
    }
    if (invalidBase || !baseDir) continue;

    const kind = source.kind ?? 'rule';
    const group = {
      name: source.name,
      ...(source.desc !== undefined ? { desc: source.desc } : {}),
      baseDir,
      entries: [],
      ...(kind !== 'rule' ? { kind, index: source.index } : {}),
    };
    const seenIds = new Map();
    const sourceEntries = [];
    const rels = [...matched.keys()].filter((rel) => !inlinePaths.has(rel)).sort();
    for (const rel of rels) {
      if (indexedPaths.has(rel)) {
        errors.push(
          `文档被多个文档源重复命中：${rel}（${indexedPaths.get(rel)} / ${source.name}）`,
        );
        continue;
      }
      indexedPaths.set(rel, source.name);
      stats.totalFiles += 1;
      const absPath = path.resolve(rootAbs, rel);
      const { entry: cachedEntry, parsed } = readEntry(absPath, cache.files[rel]);
      if (parsed) stats.parsedFiles += 1;
      nextCache.files[rel] = cachedEntry;
      if (!cachedEntry.meta) {
        missing.push(rel);
        errors.push(`${rel}: 缺少 frontmatter`);
        continue;
      }
      const pattern = matched.get(rel);
      const id = matchGlobCaptures(pattern, rel);
      if (!id) {
        errors.push(`${rel}: 无法从 glob 推导文档 ID（${pattern}）`);
        continue;
      }
      if (seenIds.has(id)) {
        errors.push(`${source.name} 分组文档 ID 重复：${id}（${seenIds.get(id)}、${rel}）`);
        continue;
      }
      seenIds.set(id, rel);
      const meta = cachedEntry.meta;
      const entry = {
        id,
        name: meta.name,
        description: meta.description,
        title: path.basename(rel, '.md'),
        path: rel,
        absPath,
        source: source.name,
        ...(kind !== 'rule'
          ? {
              kind,
              relatedRules: parseTextList(meta.relatedRules),
              questions: parseTextList(meta.questions),
              keywords: parseTextList(meta.keywords),
              ...(meta.updated !== undefined ? { updated: String(meta.updated) } : {}),
              ...(meta.source !== undefined ? { docSource: String(meta.source) } : {}),
              ...(meta.verify !== undefined ? { verify: String(meta.verify) } : {}),
            }
          : {}),
      };
      validateShape(entry, errors);
      validateTopLevel(meta, entry, errors, kind);
      if (entry.name && seenNames.has(entry.name)) {
        errors.push(`${rel}: name 重复（${entry.name}，已用于 ${seenNames.get(entry.name)}）`);
      } else if (entry.name) {
        seenNames.set(entry.name, rel);
      }
      sourceEntries.push(entry);
    }
    sourceEntries.sort((a, b) => a.id.localeCompare(b.id) || a.path.localeCompare(b.path));
    if (kind === 'rule') ruleEntries.push(...sourceEntries);
    else auxiliaryEntries.push(...sourceEntries);

    if (Array.isArray(source.inline)) {
      const selected = resolveInlineSelectors({
        rootAbs,
        source,
        sourceIndex,
        sourceEntries,
        errors,
      });
      if (selected.size > 0) {
        const files = sourceEntries
          .filter((entry) => selected.has(entry))
          .map((entry) => {
            inlinePaths.set(entry.path, source.name);
            const raw = fs.readFileSync(entry.absPath, 'utf8').trim();
            const parsed = parseFrontmatter(raw);
            return {
              path: entry.path,
              absPath: entry.absPath,
              content: parsed ? renderInlineMeta(parsed, entry.path) : raw,
            };
          });
        inlineBlocksWithSource.push({
          sourceIndex,
          block: {
            name: source.name,
            ...(source.desc !== undefined ? { desc: source.desc } : {}),
            files,
          },
        });
      }
      group.entries = sourceEntries.filter((entry) => !selected.has(entry));
    } else {
      group.entries = sourceEntries;
    }
    if (group.entries.length > 0) {
      if (kind === 'rule') groups.push(group);
      else auxiliaryGroups.push(group);
    }
  }

  const sourceByName = new Map(
    plan.map(({ source, sourceIndex }) => [source.name, { source, sourceIndex }]),
  );
  const groupByName = new Map(groups.map((group) => [group.name, group]));
  const pairOwners = new Map();
  for (const { source, sourceIndex } of plan) {
    if (!source.custom) continue;
    const customEntries = groupByName.get(source.name)?.entries ?? [];
    if (customEntries.length === 0) continue;
    const targetName = source.customTarget;
    const prefix = `uilo.config rules.sources[${sourceIndex}]（${source.name}）.custom`;
    const targetPlan = sourceByName.get(targetName);
    if (!targetPlan) {
      const hint =
        targetName === '公共规则'
          ? "（默认 target 公共规则 不存在，请显式设置 custom: { target: '...' }）"
          : '';
      errors.push(`${prefix}: target 分组不存在：${targetName}${hint}`);
      continue;
    }
    if (targetPlan.source.custom) {
      errors.push(`${prefix}: target 不能是 custom 源：${targetName}`);
      continue;
    }
    if ((targetPlan.source.kind ?? 'rule') !== 'rule') {
      errors.push(`${prefix}: target 必须是规则源：${targetName}`);
      continue;
    }
    if (targetPlan.source.inline === true || Array.isArray(targetPlan.source.inline)) {
      errors.push(`${prefix}: target 不能是 inline 源：${targetName}`);
      continue;
    }
    const targetGroup = groupByName.get(targetName);
    if (!targetGroup || targetGroup.entries.length === 0) {
      errors.push(`${prefix}: target 源未匹配到任何文档：${targetName}`);
      continue;
    }
    customBindings.push({ source: source.name, target: targetName });
    const targetById = new Map(targetGroup.entries.map((entry) => [entry.id, entry]));
    for (const customEntry of customEntries) {
      const targetEntry = targetById.get(customEntry.id);
      if (!targetEntry) {
        errors.push(
          `${customEntry.path}: 项目定制文档 ID 未在 target 分组「${targetName}」中找到：${customEntry.id}`,
        );
        continue;
      }
      const pairKey = `${targetName}\0${customEntry.id}`;
      if (pairOwners.has(pairKey)) {
        errors.push(
          `目标分组「${targetName}」文档 ID ${customEntry.id} 存在多个项目定制文档（${pairOwners.get(pairKey)}、${customEntry.path}）`,
        );
      } else {
        pairOwners.set(pairKey, customEntry.path);
      }
      const expected = `项目差异：${String(targetEntry.description ?? '').trim()}`;
      if (String(customEntry.description ?? '').trim() !== expected) {
        errors.push(`${customEntry.path}: 项目定制 description 必须为「${expected}」`);
      }
      const targetText = fs.readFileSync(path.resolve(rootAbs, targetEntry.path), 'utf8');
      if (targetText.includes(customEntry.path)) {
        errors.push(
          `${targetEntry.path}: target 规则文件不得引用项目定制文档：${customEntry.path}`,
        );
      }
    }
  }

  const ruleIds = new Set(ruleEntries.map((entry) => entry.id));
  for (const entry of auxiliaryEntries) {
    if (!entry.relatedRules || entry.relatedRules.length === 0) {
      errors.push(`${entry.path}: 非规则文档必须提供 relatedRules（至少关联一条规则）`);
    } else {
      for (const ruleId of entry.relatedRules) {
        if (!ruleIds.has(ruleId)) {
          errors.push(`${entry.path}: relatedRules 指向不存在的规则 ID：${ruleId}`);
        }
      }
    }
    if (entry.kind === 'record') {
      if (!entry.updated) errors.push(`${entry.path}: 记录文档必须提供 updated（更新时间）`);
      if (!entry.verify) errors.push(`${entry.path}: 记录文档必须提供 verify（核验命令）`);
    }
  }

  if (useCache) writeJson(path.join(stateDir, 'rules-index.json'), nextCache);

  const inlineBlocks = inlineBlocksWithSource
    .sort((a, b) => a.sourceIndex - b.sourceIndex)
    .map((item) => item.block);
  const entries = groups.flatMap((group) => group.entries);
  const alwaysEntries = resolveAlways(rootAbs, {
    always: config.always,
    entries: ruleEntries,
    inlinePaths,
    errors,
    auxiliaryEntries,
  });
  return {
    config,
    groups,
    auxiliaryGroups,
    inlineBlocks,
    entries,
    auxiliaryEntries,
    alwaysEntries,
    customBindings,
    missing,
    errors: [...new Set(errors)],
    stats,
  };
}

export function collectRules(root, options = {}) {
  const config = readRulesConfig(root);
  const result = collectRuleSources(root, config, {
    stateDir: options.stateDir,
    useCache: options.useCache,
  });
  return { rules: result.entries, missing: result.missing, stats: result.stats };
}

export function validateRules(root) {
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  const errors = [...scan.errors];
  if (!config.error) {
    try {
      errors.push(...ruleContentLimitErrors(root, scan, config));
    } catch (error) {
      errors.push(error.message);
    }
  }
  return { errors: [...new Set(errors)], rules: scan.entries };
}

const AGENTS_NOTE =
  '> 生成物：由 `uilo-agents-md build` 按 `uilo.config.*` 的 `rules` 配置生成，勿手改；修改规则文档或配置后重新运行 `uilo-agents-md build` 重建。';
const KIND_LABELS = { reference: '参考', runbook: '手册', record: '记录' };

const buildGateSection = (alwaysEntries) => {
  if (alwaysEntries.length === 0) return '';
  const ids = [...new Set(alwaysEntries.map((entry) => entry.id))]
    .map((id) => `\`${id}\``)
    .join('、');
  return [
    '# 必读门禁（强制，先于一切操作）',
    '',
    '开始任何工作前必须按顺序执行，违反视为任务未完成：',
    '',
    `1. 先输出必读清单（${ids}），再开始任何操作。`,
    '2. 用读取工具逐个读取下列文件全文（不是摘要、不是目录、不是“系统提示里已有”）：',
    ...alwaysEntries.map((entry) => `   - \`${entry.absPath}\` — 启动必读全文。`),
    '3. 上下文压缩、会话恢复或发现遗漏时，必须重新读取。',
  ].join('\n');
};

const DEFAULT_INDEX_DESC =
  '按各条目 description 判断是否与当前任务相关；命中后读取基准目录下对应文件全文，未命中不必通读。';

const buildBindingLines = (bindings) =>
  bindings.map(
    ({ source, target }) =>
      `- 「${source}」↔「${target}」：同名 ID 必须成对读取；命中其中任一条时必须同时读取该 ID 在两组下的全部条目（无论位于必读门禁还是按需索引），缺少任一视为未执行该规则。`,
  );

const addRelatedByRule = (byRule, group, ruleId) => {
  let bySource = byRule.get(ruleId);
  if (!bySource) {
    bySource = new Map();
    byRule.set(ruleId, bySource);
  }
  const key = `${group.kind}:${group.index}`;
  const item = bySource.get(key) ?? {
    kind: group.kind,
    index: group.index,
    count: 0,
  };
  item.count += 1;
  bySource.set(key, item);
};

const buildRelatedByRule = (auxiliaryGroups = []) => {
  const byRule = new Map();
  for (const group of auxiliaryGroups) {
    for (const entry of group.entries) {
      for (const ruleId of entry.relatedRules ?? []) {
        addRelatedByRule(byRule, group, ruleId);
      }
    }
  }
  return byRule;
};

const buildIndexSection = (groups, bindings = [], relatedByRule = new Map()) => {
  if (groups.length === 0) return '';
  const sections = groups.map((group) => {
    const lines = [`### ${group.name}`, ''];
    if (group.desc) lines.push(group.desc, '');
    lines.push(`> 基准目录：\`${group.baseDir}\``, '');
    for (const entry of group.entries) {
      const description = String(entry.description ?? '')
        .replace(/\s+/g, ' ')
        .trim();
      lines.push(`- \`${entry.id}\` — ${description}`);
      const related = relatedByRule.get(entry.id);
      if (related) {
        for (const item of [...related.values()].sort((a, b) => a.index.localeCompare(b.index))) {
          const label = KIND_LABELS[item.kind] ?? '文档';
          lines.push(`  - ↳ ${label}：\`${item.index}\`（相关 ${item.count} 项）`);
        }
      }
    }
    return lines.join('\n');
  });
  const bindingBlock = bindings.length
    ? ['', '规则绑定（强制）：', ...buildBindingLines(bindings)]
    : [];
  return [
    '## 按需索引',
    '',
    DEFAULT_INDEX_DESC,
    ...bindingBlock,
    ...sections.flatMap((section) => ['', section]),
  ].join('\n');
};

export const composeAuxiliaryIndex = (group) => {
  const lines = [
    `> 生成物：由 \`uilo-agents-md build\` 按 \`uilo.config.*\` 的 \`rules.sources\` 生成（kind: ${group.kind}），勿手改；修改源文档后重新运行 \`uilo-agents-md build\` 重建。`,
    '',
    `# ${group.name}`,
    '',
    `- 类型：${group.kind}（非规则，冲突时以规则与代码/测试为准）`,
    `- 触发说明：${group.desc ?? ''}`,
    `- 基准目录：\`${group.baseDir}\``,
    '',
    '## 文档',
    '',
    ...group.entries.map((entry) => {
      const lines = [
        `- \`${entry.id}\` — ${String(entry.description ?? '')
          .replace(/\s+/g, ' ')
          .trim()} — \`${entry.path}\``,
      ];
      if (entry.relatedRules?.length) {
        lines.push(`  - 关联规则：${entry.relatedRules.map((id) => `\`${id}\``).join('、')}`);
      }
      if (entry.questions?.length) lines.push(`  - 适用问题：${entry.questions.join('；')}`);
      if (entry.keywords?.length) lines.push(`  - 关键词：${entry.keywords.join('、')}`);
      if (entry.updated) lines.push(`  - 更新时间：${entry.updated}`);
      if (entry.docSource) lines.push(`  - 来源：${entry.docSource}`);
      if (entry.verify) lines.push(`  - 核验：${entry.verify}`);
      return lines.join('\n');
    }),
  ];
  return `${lines.join('\n')}\n`;
};

export const composeAuxiliaryIndexes = (root, groups) =>
  (groups ?? []).map((group) => {
    const abs = path.resolve(root, group.index);
    return {
      group,
      path: group.index,
      absPath: abs,
      content: composeAuxiliaryIndex(group),
    };
  });

export const composeAgents = (root, _rules, config, { withIndex = true } = {}) => {
  const normalized = normalizeConfigInput(root, config ?? {});
  const scan = collectRuleSources(root, normalized, { useCache: false });
  const gate = buildGateSection(scan.alwaysEntries);
  const inline = scan.inlineBlocks
    .map((block) => block.files.map((file) => file.content).join('\n\n'))
    .filter(Boolean)
    .join('\n\n');
  const alwaysPaths = new Set(scan.alwaysEntries.map((entry) => entry.path));
  const indexGroups = scan.groups
    .map((group) => ({
      ...group,
      entries: group.entries.filter((entry) => !alwaysPaths.has(entry.path)),
    }))
    .filter((group) => group.entries.length > 0);
  const relatedByRule = buildRelatedByRule(scan.auxiliaryGroups);
  const index = withIndex ? buildIndexSection(indexGroups, scan.customBindings, relatedByRule) : '';
  return [AGENTS_NOTE, gate, inline, index].filter(Boolean).join('\n\n') + '\n';
};

export const agentsBodyBytes = (root, rules, config) =>
  Buffer.byteLength(composeAgents(root, rules, config, { withIndex: false }), 'utf8');

export const ruleBodyLimitError = (root, rules, config, inlineBlocks = []) => {
  const size = agentsBodyBytes(root, rules, config);
  const limit = config.limit ?? DEFAULT_RULE_LIMIT;
  if (size <= limit) return null;
  const detail = inlineBlocks
    .map((block) => {
      const bytes = Buffer.byteLength(block.files.map((file) => file.content).join('\n\n'), 'utf8');
      return `  - ${block.name}：${bytes} 字节`;
    })
    .join('\n');
  return `规则文档正文超过 ${limit} 字节（当前 ${size} 字节；rules.limit 可调整）。请精简 inline 源、移出 inline 或调高 rules.limit：\n${detail}`;
};

export const ruleIndexEntryCount = (scan) => {
  const alwaysPaths = new Set((scan.alwaysEntries ?? []).map((entry) => entry.path));
  return (scan.groups ?? []).reduce(
    (total, group) => total + group.entries.filter((entry) => !alwaysPaths.has(entry.path)).length,
    0,
  );
};

const purityLineError = (rel, lineIndex, line) => {
  for (const [label, pattern] of DEFAULT_PURITY_PATTERNS) {
    if (pattern.test(line)) {
      return `${rel}:${lineIndex + 1} 规则文档包含疑似状态/记录内容「${label}」（请移到非规则文档，或关闭 rules.purity）`;
    }
  }
  return null;
};

const purityErrorsForScan = (scan) => {
  const errors = [];
  const docs = new Map();
  for (const group of scan.groups ?? []) {
    for (const entry of group.entries) {
      docs.set(entry.path, fs.readFileSync(entry.absPath, 'utf8'));
    }
  }
  for (const block of scan.inlineBlocks ?? []) {
    for (const file of block.files) docs.set(file.path, file.content);
  }
  for (const [rel, text] of docs) {
    for (const [lineIndex, line] of text.split('\n').entries()) {
      const error = purityLineError(rel, lineIndex, line);
      if (error) errors.push(error);
    }
  }
  return errors;
};

export const ruleContentLimitErrors = (root, scan, config) => {
  const errors = [];
  const bodyError = ruleBodyLimitError(root, scan.entries, config, scan.inlineBlocks);
  if (bodyError) errors.push(bodyError);
  const totalBytes = Buffer.byteLength(composeAgents(root, scan.entries, config), 'utf8');
  const totalLimit = config.totalLimit ?? DEFAULT_TOTAL_LIMIT;
  if (totalBytes > totalLimit) {
    errors.push(
      `规则文档总大小超过 ${totalLimit} 字节（当前 ${totalBytes} 字节；rules.totalLimit 可调整）。请减少索引条目或把非规则文档移出规则源。`,
    );
  }
  const entries = ruleIndexEntryCount(scan);
  const indexLimit = config.indexLimit ?? DEFAULT_INDEX_LIMIT;
  if (entries > indexLimit) {
    errors.push(`按需索引条目超过 ${indexLimit} 条（当前 ${entries} 条；rules.indexLimit 可调整）`);
  }
  if (config.purity) errors.push(...purityErrorsForScan(scan));
  return errors;
};

export const buildRuleDocuments = (root, rules, config, { dryRun = false, files } = {}) => {
  const normalized = normalizeConfigInput(root, config ?? {});
  const scan = collectRuleSources(root, normalized, { useCache: false });
  if (scan.errors.length > 0) {
    throw new Error([...new Set(scan.errors)].join('\n'));
  }
  const limitErrors = ruleContentLimitErrors(root, scan, normalized);
  if (limitErrors.length > 0) throw new Error([...new Set(limitErrors)].join('\n'));
  const targets = [...new Set(files?.length ? files : ruleOutputFiles(normalized))];
  const content = composeAgents(root, scan.entries, normalized);
  const changes = [];
  for (const file of targets) {
    const target = path.resolve(root, file);
    const rel = path.relative(root, target).split(path.sep).join('/') || file;
    const actual = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (actual === content) continue;
    changes.push({
      code: actual ? 'agents/updated' : 'agents/generated',
      path: rel,
      action: actual ? 'update' : 'write',
      target,
      content,
    });
  }
  for (const item of composeAuxiliaryIndexes(root, scan.auxiliaryGroups)) {
    const actual = fs.existsSync(item.absPath) ? fs.readFileSync(item.absPath, 'utf8') : '';
    if (actual === item.content) continue;
    changes.push({
      code: actual ? 'agents/auxiliary-updated' : 'agents/auxiliary-generated',
      path: item.path,
      action: actual ? 'update' : 'write',
      target: item.absPath,
      content: item.content,
    });
  }
  if (!dryRun && changes.length > 0) {
    const staged = [];
    try {
      for (const [index, change] of changes.entries()) {
        const tmp = `${change.target}.${process.pid}.${index}.tmp`;
        fs.mkdirSync(path.dirname(change.target), { recursive: true });
        fs.writeFileSync(tmp, change.content);
        staged.push({ tmp, target: change.target });
      }
      for (const item of staged) fs.renameSync(item.tmp, item.target);
    } catch (error) {
      for (const item of staged) fs.rmSync(item.tmp, { force: true });
      throw error;
    }
  }
  return changes.map(({ code, path: rel, action }) => ({ code, path: rel, action }));
};

export const writeAgentsIndex = (root, rules, config, file) => {
  const target = path.resolve(root, file || 'AGENTS.md');
  buildRuleDocuments(root, rules, config, { files: [file || 'AGENTS.md'] });
  return target;
};
