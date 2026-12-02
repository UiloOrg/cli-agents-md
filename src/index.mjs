import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CATEGORIES = [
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

export const TAGS = [
  ...CATEGORIES,
  'start',
  'rule-loading',
  'review',
  'coding',
  'docs',
  'release',
  'testing',
  'security',
  'deploy',
];

export const SCOPES = ['public', 'project', 'local'];
export const READS = ['required', 'reference'];
export const REQUIRED_FIELDS = ['name', 'description'];

const ALWAYS_IDS = new Set(['core/规则体系', 'core/架构与仓库', 'core/代码规范']);
const REFERENCE_IDS = new Set([
  'core/github-仓库与MCP',
  'core/规则维护',
  'frontend/复合组件透传规范',
  'frontend/统一状态组件',
  'testing/覆盖率',
]);

const EXCLUDED = new Set(['README.md', 'AGENTS.md']);
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.vitepress',
  '.turbo',
]);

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

const normalizeMeta = (meta) => {
  const raw =
    meta.metadata && typeof meta.metadata === 'object'
      ? { ...meta, ...meta.metadata }
      : { ...meta };
  delete raw.metadata;
  if (typeof raw.tags === 'string') {
    raw.tags = raw.tags
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (typeof raw.applies === 'string') {
    raw.applies = raw.applies
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (typeof raw.always === 'string') raw.always = raw.always === 'true';
  return raw;
};

const statSafe = (target) => {
  try {
    return fs.statSync(target);
  } catch {
    return null;
  }
};

const walk = (dir, seen = new Set()) => {
  const output = [];
  const stat = statSafe(dir);
  if (!stat?.isDirectory()) return output;
  const real = fs.realpathSync(dir);
  if (seen.has(real)) return output;
  seen.add(real);
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const abs = path.join(dir, entry.name);
    const entryStat = statSafe(abs);
    if (!entryStat) continue;
    if (entryStat.isDirectory()) {
      if (entry.name === 'templates') continue;
      output.push(...walk(abs, seen));
      continue;
    }
    if (!entryStat.isFile() || !entry.name.endsWith('.md') || EXCLUDED.has(entry.name)) continue;
    output.push(abs);
  }
  return output;
};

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

export const isRulesRepo = (root) => {
  try {
    return (
      JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).name === 'agent-rules'
    );
  } catch {
    return false;
  }
};

const publicRoot = (root) => {
  const mounted = path.join(root, 'docs/agents');
  const source = path.join(root, 'docs/uilo-rules');
  if (walk(mounted).length > 0) return mounted;
  if (walk(source).length > 0) return source;
  return null;
};

const deriveId = (root, file, scope) => {
  const rel = path.relative(root, file).split(path.sep).join('/');
  if (rel === 'AGENTS.md') return 'AGENTS';
  const prefixes = [
    'docs/agents/',
    'docs/uilo-rules/',
    'docs/agents.project/',
    'docs/agents.local/',
  ];
  const prefix = prefixes.find((item) => rel.startsWith(item));
  const base = (prefix ? rel.slice(prefix.length) : rel).replace(/\.md$/, '');
  if (scope === 'project') return `project/${base}`;
  if (scope === 'local') return `local/${base}`;
  return base;
};

const loadCache = (stateDir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(stateDir, 'rules-index.json'), 'utf8'));
  } catch {
    return { files: {} };
  }
};

const writeJson = (file, value) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  fs.renameSync(tmp, file);
};

const candidatesForScope = (root, scope, includeLocal) => {
  const output = [];
  if (scope === 'public') {
    if (isRulesRepo(root)) {
      for (const theme of RULE_THEME_NAMES) output.push(...walk(path.join(root, theme)));
    } else {
      const dir = publicRoot(root);
      if (dir) output.push(...walk(dir));
    }
  }
  if (scope === 'project') {
    output.push(...walk(path.join(root, 'docs/agents.project')));
  }
  if (scope === 'local' && includeLocal) {
    output.push(...walk(path.join(root, 'docs/agents.local')));
  }
  return output;
};

const defaults = (root, options = {}) => ({
  stateDir: options.stateDir ?? path.join(root, '.kilo/state'),
  includeLocal: options.includeLocal ?? true,
});

const legacyCategory = (rel) => {
  const parts = rel.split('/');
  const theme = parts[0] === 'docs' ? parts[2] : parts[0];
  return CATEGORIES.includes(theme) ? theme : 'core';
};

const legacyField = (text, key) => {
  const match = text.match(new RegExp(`^>\\s*${key}：(.+)$`, 'm'));
  return match ? match[1].trim() : '';
};

const legacyMeta = (text, rel) => {
  const titleMatch = text.match(/^#\s+(.+)$/m);
  const key = legacyField(text, '关键结论');
  if (!titleMatch || !key) return null;
  const category = legacyCategory(rel);
  return {
    title: titleMatch[1].trim(),
    description: key.length > 200 ? `${key.slice(0, 197)}…` : key,
    category,
    tags: [category],
    read: legacyField(text, '必读级别').includes('参考') ? 'reference' : 'required',
    applies: ['**'],
    verify: legacyField(text, '验证') || 'manual: 待迁移',
    updated: legacyField(text, '最后更新') || '1970-01-01',
    legacy: true,
  };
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

const resolveMeta = (entry, file, rel, legacy) => {
  if (entry.meta) return true;
  const fallback = legacyMeta(fs.readFileSync(file, 'utf8'), rel);
  if (!fallback) return false;
  entry.meta = fallback;
  legacy.push(rel);
  return true;
};

export function collectRules(root, options = {}) {
  const { stateDir, includeLocal } = defaults(root, options);
  const useCache = options.useCache ?? true;
  const cache = useCache ? loadCache(stateDir) : { files: {} };
  const nextCache = { files: {} };
  const rules = [];
  const missing = [];
  const legacy = [];
  let parsedFiles = 0;

  for (const scope of ['public', 'project', 'local']) {
    for (const file of candidatesForScope(root, scope, includeLocal)) {
      const rel = path.relative(root, file).split(path.sep).join('/');
      const { entry, parsed } = readEntry(file, cache.files[rel]);
      if (parsed) parsedFiles += 1;
      nextCache.files[rel] = entry;
      if (!resolveMeta(entry, file, rel, legacy)) {
        missing.push(rel);
        continue;
      }
      const meta = normalizeMeta(entry.meta);
      const id = meta.id || deriveId(root, file, scope);
      rules.push({
        ...meta,
        id,
        title: meta.title || path.basename(file, '.md'),
        category: meta.category || id.split('/')[0],
        read: meta.read || (REFERENCE_IDS.has(id) ? 'reference' : 'required'),
        scope: meta.scope || scope,
        tags: meta.tags || [],
        verify: meta.verify || '',
        updated: meta.updated || '',
        path: rel,
        hash: entry.hash,
      });
    }
  }

  if (useCache) writeJson(path.join(stateDir, 'rules-index.json'), nextCache);
  return {
    rules,
    missing,
    legacy,
    stats: { parsedFiles, totalFiles: rules.length + missing.length, legacyFiles: legacy.length },
  };
}

const validateTags = (rule, errors) => {
  if (rule.tags === undefined) return;
  if (!Array.isArray(rule.tags)) {
    errors.push(`${rule.path}: tags 必须是数组`);
    return;
  }
  for (const tag of rule.tags) {
    if (!TAGS.includes(tag)) errors.push(`${rule.path}: tag 非法（${tag}）`);
  }
};

const validateShape = (rule, errors) => {
  for (const field of REQUIRED_FIELDS) {
    if (rule[field] === undefined || rule[field] === '') errors.push(`${rule.path}: 缺少 ${field}`);
  }
  if (rule.name && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(rule.name))) {
    errors.push(`${rule.path}: name 必须是小写 kebab-case`);
  }
  if (rule.name && String(rule.name).length > 64) errors.push(`${rule.path}: name 超过 64 字`);
  if (rule.title && String(rule.title).length > 30) errors.push(`${rule.path}: title 超过 30 字`);
  if (rule.description && String(rule.description).length > 1024) {
    errors.push(`${rule.path}: description 超过 1024 字`);
  }
};

const validateEnums = (rule, errors) => {
  if (rule.category && !CATEGORIES.includes(rule.category))
    errors.push(`${rule.path}: category 非法（${rule.category}）`);
  if (rule.scope && !SCOPES.includes(rule.scope))
    errors.push(`${rule.path}: scope 非法（${rule.scope}）`);
  if (rule.read && !READS.includes(rule.read))
    errors.push(`${rule.path}: read 非法（${rule.read}）`);
  if (rule.applies !== undefined && (!Array.isArray(rule.applies) || rule.applies.length === 0)) {
    errors.push(`${rule.path}: applies 必须是非空数组`);
  }
  if (rule.updated && !/^\d{4}-\d{2}-\d{2}$/.test(String(rule.updated))) {
    errors.push(`${rule.path}: updated 必须是 YYYY-MM-DD`);
  }
};

const SKILL_FIELDS = new Set(['name', 'description', 'license', 'compatibility', 'metadata']);

const validateSkillTopLevel = (meta, rule, errors) => {
  for (const key of Object.keys(meta)) {
    if (!SKILL_FIELDS.has(key)) {
      errors.push(`${rule.path}: 顶层字段 ${key} 不在 Agent Skills 规范内（应放入 metadata）`);
    }
  }
};

const validateSkillText = (meta, rule, errors) => {
  if (meta.name && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(meta.name))) {
    errors.push(`${rule.path}: name 必须是小写 kebab-case`);
  }
  if (meta.name && String(meta.name).length > 64) errors.push(`${rule.path}: name 超过 64 字`);
  if (!meta.description) errors.push(`${rule.path}: 缺少 description`);
  if (meta.description && String(meta.description).length > 1024) {
    errors.push(`${rule.path}: description 超过 1024 字`);
  }
  if (meta.compatibility && String(meta.compatibility).length > 500) {
    errors.push(`${rule.path}: compatibility 超过 500 字`);
  }
};

const validateSkillMetadata = (meta, rule, errors) => {
  if (meta.metadata !== undefined && typeof meta.metadata !== 'object') {
    errors.push(`${rule.path}: metadata 必须是键值对象`);
  }
  if (typeof meta.metadata !== 'object') return;
  for (const [key, value] of Object.entries(meta.metadata)) {
    if (typeof value !== 'string') errors.push(`${rule.path}: metadata.${key} 必须是字符串`);
  }
};

const validateSkillFrontmatter = (root, rule, errors) => {
  const parsed = parseFrontmatter(fs.readFileSync(path.join(root, rule.path), 'utf8'));
  if (!parsed) {
    errors.push(`${rule.path}: 缺少 frontmatter`);
    return;
  }
  validateSkillTopLevel(parsed.meta, rule, errors);
  validateSkillText(parsed.meta, rule, errors);
  validateSkillMetadata(parsed.meta, rule, errors);
};

export function validateRules(root, { stateDir, includeLocal = true } = {}) {
  const { rules, missing, legacy } = collectRules(root, {
    stateDir,
    includeLocal,
    useCache: false,
  });
  const isLocal = (file) => file.startsWith('docs/agents.local/');
  const errors = [
    ...missing.filter((file) => !isLocal(file)).map((file) => `${file}: 缺少 frontmatter`),
    ...legacy
      .filter((file) => !isLocal(file))
      .map((file) => `${file}: 旧格式规则，缺少 frontmatter`),
  ];
  const seen = new Set();
  const names = new Set();
  for (const rule of rules) {
    validateShape(rule, errors);
    validateEnums(rule, errors);
    validateTags(rule, errors);
    validateSkillFrontmatter(root, rule, errors);
    if (seen.has(rule.id)) errors.push(`${rule.path}: id 重复（${rule.id}）`);
    seen.add(rule.id);
    if (rule.name && names.has(rule.name)) errors.push(`${rule.path}: name 重复（${rule.name}）`);
    if (rule.name) names.add(rule.name);
  }
  return { errors, rules };
}

const globToRegex = (glob) =>
  new RegExp(
    `^${glob
      .replace(/[.+^${}()|[\]\\]/g, '\\$&')
      .replace(/\*\*/g, '§')
      .replace(/\*/g, '[^/]*')
      .replace(/§/g, '.*')}$`,
  );

export function matchesApplies(applies, target) {
  if (!target) return true;
  const list = Array.isArray(applies) ? applies : [applies];
  return list.some((glob) => {
    if (glob === '**') return true;
    const normalized = String(glob);
    if (normalized.endsWith('/**') && target.startsWith(normalized.slice(0, -3))) return true;
    return globToRegex(normalized).test(target);
  });
}

const readState = (stateDir) => {
  try {
    return JSON.parse(fs.readFileSync(path.join(stateDir, 'rules-read.json'), 'utf8'));
  } catch {
    return { rules: {} };
  }
};

const matchesStage = (rule, stage) => {
  if (!stage) return true;
  const tags = rule.tags || [];
  if (stage === 'start') return tags.some((tag) => ['start', 'rule-loading'].includes(tag));
  if (stage === 'finish') return tags.some((tag) => ['release', 'testing', 'review'].includes(tag));
  return true;
};

const matchesRule = (rule, options, required) => {
  if (required && rule.read !== 'required') return false;
  if (options.scope && rule.scope !== options.scope) return false;
  if (options.category && rule.category !== options.category) return false;
  if (options.tag && !(rule.tags || []).includes(options.tag)) return false;
  if (options.applies && rule.applies && !matchesApplies(rule.applies, options.applies))
    return false;
  return matchesStage(rule, options.stage);
};

const classifyRules = (rules, state) => {
  const mustRead = [];
  const changed = [];
  const alreadyRead = [];
  for (const rule of rules) {
    const entry = state.rules?.[rule.id];
    if (!entry) mustRead.push(rule);
    else if (entry.hash !== rule.hash) changed.push(rule);
    else alreadyRead.push(rule);
  }
  return { mustRead, changed, alreadyRead };
};

export function planRules(root, options = {}) {
  const { stateDir, includeLocal } = defaults(root, options);
  const { required = true, delta = false } = options;
  const { rules, legacy, stats } = collectRules(root, { stateDir, includeLocal });
  const state = readState(stateDir);
  const filtered = rules.filter((rule) => matchesRule(rule, options, required));
  const withStatus = (rule) => {
    const entry = state.rules?.[rule.id];
    return { ...rule, status: !entry ? 'unread' : entry.hash === rule.hash ? 'read' : 'changed' };
  };
  if (!delta) return { rules: filtered.map(withStatus), legacy, stats };
  return { ...classifyRules(filtered, state), legacy, stats };
}

export function markRules(root, ids, options = {}) {
  const { stateDir, includeLocal } = defaults(root, options);
  const { rules } = collectRules(root, { stateDir, includeLocal });
  const state = readState(stateDir);
  state.rules = state.rules || {};
  const unknown = [];
  for (const id of ids) {
    const rule = rules.find((item) => item.id === id);
    if (!rule) {
      unknown.push(id);
      continue;
    }
    state.rules[id] = { path: rule.path, hash: rule.hash, readAt: new Date().toISOString() };
  }
  if (unknown.length) return { ok: false, unknown };
  writeJson(path.join(stateDir, 'rules-read.json'), state);
  return { ok: true, count: ids.length };
}

export function ensureRules(root, options = {}) {
  const { stateDir, includeLocal } = defaults(root, options);
  const { rules } = collectRules(root, { stateDir, includeLocal });
  const requiredRules = rules.filter((item) => item.read === 'required');
  const classified = classifyRules(requiredRules, readState(stateDir));
  const missing = classified.mustRead.map((item) => item.id);
  const changed = classified.changed.map((item) => item.id);
  return { ok: missing.length === 0 && changed.length === 0, missing, changed };
}

export function clearCache(stateDir) {
  const file = path.join(stateDir, 'rules-index.json');
  if (fs.existsSync(file)) fs.rmSync(file);
}

const briefOf = (rule) => ({
  id: rule.id,
  title: rule.title,
  description: rule.description,
  category: rule.category,
  tags: rule.tags,
  scope: rule.scope,
  read: rule.read,
  status: rule.status,
  path: rule.path,
});

const printTable = (rules) => {
  if (rules.length === 0) {
    console.log('（无匹配规则）');
    return;
  }
  const showStatus = rules.some((rule) => rule.status);
  const rows = rules.map((rule) => [
    rule.id,
    ...(showStatus ? [rule.status] : []),
    rule.read,
    rule.scope,
    rule.category,
    rule.title,
    (rule.tags || []).join(','),
    rule.path,
  ]);
  const header = [
    'ID',
    ...(showStatus ? ['STATUS'] : []),
    'READ',
    'SCOPE',
    'CATEGORY',
    'TITLE',
    'TAGS',
    'PATH',
  ];
  const widths = header.map((cell, index) =>
    Math.max(cell.length, ...rows.map((row) => String(row[index]).length)),
  );
  const line = (row) => row.map((cell, index) => String(cell).padEnd(widths[index])).join('  ');
  console.log(line(header));
  for (const row of rows) console.log(line(row));
};

const readOptions = (argv, root) => {
  const has = (name) => argv.includes(name);
  const value = (name) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : '';
  };
  return {
    has,
    value,
    stateDir: path.resolve(root, value('--state') || '.kilo/state'),
    includeLocal: !has('--no-local'),
    json: has('--json'),
    brief: has('--brief'),
    stats: has('--stats'),
    required: has('--required'),
    delta: has('--delta'),
    scope: value('--scope') || undefined,
    category: value('--category') || undefined,
    tag: value('--tag') || undefined,
    applies: value('--applies') || undefined,
    stage: value('--stage') || undefined,
  };
};

const INDEX_BEGIN = '<!-- RULES-INDEX:BEGIN -->';
const INDEX_END = '<!-- RULES-INDEX:END -->';

const indexOrder = (rule) =>
  `${rule.scope === 'public' ? 0 : rule.scope === 'project' ? 1 : 2}:${rule.read === 'required' ? 0 : 1}:${rule.id}`;

const readPackage = (root) => {
  const pkgFile = path.join(root, 'package.json');
  if (!fs.existsSync(pkgFile)) return null;
  try {
    return JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
  } catch {
    return null;
  }
};

const usesSubrepoCommands = (root) => {
  if (fs.existsSync(path.join(root, 'docs', 'uilo-rules'))) return false;
  const pkg = readPackage(root);
  if (!pkg) return false;
  if (pkg.name === '@uilo/cli-rules') return true;
  return Boolean({ ...pkg.dependencies, ...pkg.devDependencies }['@uilo/cli-rules']);
};

const indexCommands = (root) => {
  const pkg = readPackage(root);
  if (!pkg && fs.existsSync(path.join(root, 'Cargo.toml'))) return null;
  if (!usesSubrepoCommands(root)) {
    return {
      validate: 'pnpm rules:validate',
      check: 'pnpm rules:index --check',
      write: 'pnpm rules:index --write',
      ensure: 'pnpm rules:ensure',
    };
  }
  if (readPackage(root)?.name === '@uilo/cli-rules') {
    return {
      validate: 'node src/cli.mjs validate',
      check: 'node src/cli.mjs index --check',
      write: 'node src/cli.mjs index --write',
      ensure: 'node src/cli.mjs ensure',
    };
  }
  return {
    validate: 'uilo-rules validate',
    check: 'uilo-rules index --check',
    write: 'uilo-rules index --write',
    ensure: 'uilo-rules ensure',
  };
};

export const buildIndexSection = (rules, root = process.cwd()) => {
  const prefix = rules.some((rule) => rule.path.startsWith('docs/agents/'))
    ? 'docs/agents/'
    : 'docs/uilo-rules/';
  const commands = indexCommands(root);
  const subrepo = usesSubrepoCommands(root);
  const sorted = [...rules]
    .filter((rule) => rule.scope !== 'local' && rule.read === 'required')
    .sort((a, b) => indexOrder(a).localeCompare(indexOrder(b)));
  const isAlways = (rule) =>
    ALWAYS_IDS.has(rule.id) || rule.always === true || (rule.tags || []).includes('start');
  const line = (rule) =>
    `- ${rule.id} — ${String(rule.description || '')
      .replace(/\s+/g, ' ')
      .trim()}`;
  const lines = [
    INDEX_BEGIN,
    '',
    '## 规则索引（必读，常驻）',
    '',
    ...(commands
      ? [
          `- 新会话：先 \`${commands.validate}\`，再 \`${commands.check}\`；索引不一致时 \`${commands.write}\`，再按本区块读取。`,
          `- 路径：\`${prefix}<id>.md\`（id 即相对路径）；结束前 \`${commands.ensure}\`。`,
        ]
      : ['- 本仓无 Node CLI；规则索引由父仓同步，规则以 `docs/agents/` 为唯一源。']),
    ...(subrepo && commands
      ? ['- 独立克隆：`git clone --recurse-submodules`；规则以本仓 `docs/agents/` 为准。']
      : []),
    '',
    '### 始终必读',
    '',
    ...sorted.filter(isAlways).map(line),
    '',
    '### 按改动面必读（命中后再读）',
    '',
    ...sorted.filter((rule) => !isAlways(rule)).map(line),
    '',
    INDEX_END,
  ];
  return lines.join('\n');
};

const writeText = (file, text) => {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
};

export const readOptional = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

export const composeAgents = (root, rules) => {
  const project = readOptional(path.join(root, 'AGENTS.project.md'));
  const local = readOptional(path.join(root, 'AGENTS.local.md'));
  const section = buildIndexSection(rules, root);
  return [project, local, section].filter(Boolean).join('\n\n') + '\n';
};

export const writeAgentsIndex = (root, rules, file) => {
  const target = path.resolve(root, file || 'AGENTS.md');
  writeText(target, composeAgents(root, rules));
  return target;
};

const cmdCheck = (root, options) => {
  const indexFile = path.resolve(root, options.value('--file') || 'AGENTS.md');
  const { rules } = collectRules(root, {
    stateDir: options.stateDir,
    includeLocal: false,
    useCache: false,
  });
  const errors = [];
  const actual = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf8') : '';
  if (!actual) {
    console.log(`提示：${path.relative(root, indexFile)} 未生成，运行 uilo-rules index --write`);
    return 0;
  }
  if (actual !== composeAgents(root, rules)) {
    errors.push(
      `${path.relative(root, indexFile)}: 产物与规则源不一致（运行 uilo-rules index --write）`,
    );
  }
  if (errors.length) {
    for (const error of errors) console.error(`- ${error}`);
    console.error(`规则索引校验：失败 ${errors.length} 项`);
    return 1;
  }
  console.log(`规则索引校验：通过（${rules.length} 条）`);
  return 0;
};

const cmdValidate = (root, options) => {
  const result = validateRules(root, {
    stateDir: options.stateDir,
    includeLocal: options.includeLocal,
  });
  if (result.errors.length) {
    for (const error of result.errors) console.error(`- ${error}`);
    console.error(`规则元数据校验：失败 ${result.errors.length} 项`);
    return 1;
  }
  console.log(`规则元数据校验：通过（${result.rules.length} 条）`);
  return 0;
};

const cmdCache = (options) => {
  if (options.has('--clear')) {
    clearCache(options.stateDir);
    console.log('规则缓存已清除');
    return 0;
  }
  const cache = loadCache(options.stateDir);
  console.log(
    JSON.stringify(
      { stateDir: options.stateDir, files: Object.keys(cache.files || {}).length },
      null,
      2,
    ),
  );
  return 0;
};

const cmdMark = (root, options) => {
  const ids = (options.value('--read') || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (ids.length === 0) {
    console.error('缺少 --read');
    return 1;
  }
  const result = markRules(root, ids, {
    stateDir: options.stateDir,
    includeLocal: options.includeLocal,
  });
  if (!result.ok) {
    for (const id of result.unknown) console.error(`- 未知规则：${id}`);
    return 1;
  }
  console.log(`已记录 ${result.count} 条规则`);
  return 0;
};

const cmdEnsure = (root, options) => {
  const started = Date.now();
  const result = ensureRules(root, {
    stateDir: options.stateDir,
    includeLocal: options.includeLocal,
  });
  if (options.json) console.log(JSON.stringify(result, null, 2));
  else if (!result.ok) {
    for (const id of result.missing) console.error(`- 未读：${id}`);
    for (const id of result.changed) console.error(`- 已变更需重读：${id}`);
  }
  if (options.stats)
    console.error(`stats: ${JSON.stringify({ durationMs: Date.now() - started })}`);
  return result.ok ? 0 : 1;
};

const printDelta = (result, options) => {
  const selected = options.brief ? briefOf : (rule) => rule;
  if (options.json) {
    console.log(
      JSON.stringify(
        {
          mustRead: result.mustRead.map(selected),
          changed: result.changed.map(selected),
          alreadyRead: result.alreadyRead.map(briefOf),
        },
        null,
        2,
      ),
    );
    return;
  }
  console.log('需读取：');
  printTable(result.mustRead);
  if (result.changed.length) {
    console.log('\n已变更需重读：');
    printTable(result.changed);
  }
  if (result.alreadyRead.length) {
    console.log('\n已读：');
    printTable(result.alreadyRead);
  }
};

const printRules = (result, options) => {
  const selected = options.brief ? briefOf : (rule) => rule;
  if (options.json) {
    console.log(JSON.stringify({ version: 1, rules: result.rules.map(selected) }, null, 2));
    return;
  }
  console.log('提示：STATUS=read 的规则已读且未变更，无需重读；恢复/压缩后用 --delta 只列差异。\n');
  printTable(result.rules);
};

const cmdPlan = (command, root, options) => {
  const started = Date.now();
  const result = planRules(root, { ...options, required: command === 'plan' || options.required });
  if (result.legacy?.length)
    console.error(`警告：${result.legacy.length} 个规则仍是旧格式，请更新规则子模块指针`);
  if (result.mustRead) printDelta(result, options);
  else printRules(result, options);
  if (options.stats)
    console.error(
      `stats: ${JSON.stringify({ ...result.stats, durationMs: Date.now() - started })}`,
    );
  return 0;
};

export function runRulesCommand(command, argv, root) {
  const options = readOptions(argv, root);
  if (command === 'index' && options.has('--write')) {
    const { rules } = collectRules(root, {
      stateDir: options.stateDir,
      includeLocal: false,
      useCache: false,
    });
    const target = writeAgentsIndex(root, rules, options.value('--file'));
    console.log(
      `已生成规则索引：${path.relative(root, target)}（${rules.filter((rule) => rule.scope !== 'local').length} 条）`,
    );
    return 0;
  }
  if (command === 'index' && options.has('--check')) return cmdCheck(root, options);
  if (command === 'validate') return cmdValidate(root, options);
  if (command === 'cache') return cmdCache(options);
  if (command === 'mark') return cmdMark(root, options);
  if (command === 'ensure') return cmdEnsure(root, options);
  return cmdPlan(command, root, options);
}
