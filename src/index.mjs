import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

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

const DEFAULT_ALWAYS = ['core/规则体系'];
const CONFIG_FILES = [
  'rules.config.ts',
  'rules.config.mjs',
  'rules.config.js',
  'rules.config.json',
];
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
const SKILL_FIELDS = new Set(['name', 'description', 'license', 'compatibility', 'metadata']);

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
  const source = path.join(root, 'docs/agents');
  if (walk(mounted).length > 0) return mounted;
  if (walk(source).length > 0) return source;
  return null;
};

const deriveId = (root, file, scope) => {
  const rel = path.relative(root, file).split(path.sep).join('/');
  if (rel === 'AGENTS.md') return 'AGENTS';
  const prefixes = [
    'docs/agents/',
    'docs/agents/',
    'docs/agents.project/',
    'docs/agents.local/',
  ];
  const prefix = prefixes.find((item) => rel.startsWith(item));
  const base = (prefix ? rel.slice(prefix.length) : rel).replace(/\.md$/, '');
  if (scope === 'project') return `project/${base}`;
  if (scope === 'local') return `local/${base}`;
  return base;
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
  if (scope === 'project') output.push(...walk(path.join(root, 'docs/agents.project')));
  if (scope === 'local' && includeLocal) output.push(...walk(path.join(root, 'docs/agents.local')));
  return output;
};

const defaults = (root, options = {}) => ({
  stateDir: options.stateDir ?? path.join(root, '.kilo/state'),
  includeLocal: options.includeLocal ?? true,
});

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

export function collectRules(root, options = {}) {
  const { stateDir, includeLocal } = defaults(root, options);
  const useCache = options.useCache ?? true;
  const cache = useCache ? loadCache(stateDir) : { files: {} };
  const nextCache = { files: {} };
  const rules = [];
  const missing = [];
  let parsedFiles = 0;

  for (const scope of ['public', 'project', 'local']) {
    for (const file of candidatesForScope(root, scope, includeLocal)) {
      const rel = path.relative(root, file).split(path.sep).join('/');
      const { entry, parsed } = readEntry(file, cache.files[rel]);
      if (parsed) parsedFiles += 1;
      nextCache.files[rel] = entry;
      if (!entry.meta) {
        missing.push(rel);
        continue;
      }
      rules.push({
        id: deriveId(root, file, scope),
        name: entry.meta.name,
        description: entry.meta.description,
        title: path.basename(file, '.md'),
        scope,
        path: rel,
      });
    }
  }

  if (useCache) writeJson(path.join(stateDir, 'rules-index.json'), nextCache);
  return {
    rules,
    missing,
    stats: { parsedFiles, totalFiles: rules.length + missing.length },
  };
}

const requireConfig = createRequire(import.meta.url);

const normalizeRulesConfig = (raw) => ({
  always: Array.isArray(raw?.always)
    ? raw.always.filter((id) => typeof id === 'string' && id.trim())
    : [],
  resident: Array.isArray(raw?.resident)
    ? raw.resident.filter((id) => typeof id === 'string' && id.trim())
    : [],
  error: null,
});

export const readRulesConfig = (root) => {
  const name = CONFIG_FILES.find((file) => fs.existsSync(path.join(root, file)));
  if (!name) return normalizeRulesConfig({});

  const file = path.join(root, name);
  try {
    if (name.endsWith('.json')) {
      return normalizeRulesConfig(JSON.parse(fs.readFileSync(file, 'utf8')));
    }
    Reflect.deleteProperty(requireConfig.cache, requireConfig.resolve(file));
    const loaded = requireConfig(file);
    return normalizeRulesConfig(loaded?.default ?? loaded);
  } catch (error) {
    return { ...normalizeRulesConfig({}), error: `${name} 无法加载：${error.message}` };
  }
};

export const readResidentBody = (root, rule) =>
  fs.readFileSync(path.join(root, rule.path), 'utf8').trim();

const residentWithMeta = (raw, rule) => {
  const parsed = parseFrontmatter(raw);
  if (!parsed) return raw;
  const description = String(parsed.meta.description ?? '')
    .replace(/\s+/g, ' ')
    .trim();
  const body = (parsed.body ?? '').trim();
  if (!description) return body;
  const note = `> 规则 \`${parsed.meta.name || rule.id}\` — ${description}`;
  const [title, ...rest] = body.split('\n');
  if (title?.startsWith('# ')) return [title, '', note, ...rest].join('\n');
  return body ? `${note}\n\n${body}` : note;
};

export const buildResidentSection = (root, rules, config) => {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  return config.resident
    .map((id) => {
      const rule = byId.get(id);
      if (!rule) throw new Error(`resident 规则不存在：${id}`);
      return residentWithMeta(readResidentBody(root, rule), rule);
    })
    .join('\n\n');
};

export const alwaysIds = (config) => [...new Set([...DEFAULT_ALWAYS, ...config.always])];

const validateShape = (rule, errors) => {
  if (rule.name === undefined || rule.name === '') errors.push(`${rule.path}: 缺少 name`);
  if (rule.description === undefined || rule.description === '') {
    errors.push(`${rule.path}: 缺少 description`);
  }
  if (rule.name && !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(String(rule.name))) {
    errors.push(`${rule.path}: name 必须是小写 kebab-case`);
  }
  if (rule.name && String(rule.name).length > 64) errors.push(`${rule.path}: name 超过 64 字`);
  if (rule.description && String(rule.description).length > 1024) {
    errors.push(`${rule.path}: description 超过 1024 字`);
  }
};

const validateTopLevel = (meta, rule, errors) => {
  for (const key of Object.keys(meta)) {
    if (!SKILL_FIELDS.has(key)) {
      errors.push(`${rule.path}: 顶层字段 ${key} 不在 Agent Skills 规范内（应放入 metadata）`);
    }
  }
};

const checkConfigIds = (config, known, errors) => {
  for (const id of config.always) {
    if (!known.has(id)) errors.push(`rules.config: always 规则不存在（${id}）`);
  }
  for (const id of config.resident) {
    if (!known.has(id)) errors.push(`rules.config: resident 规则不存在（${id}）`);
    if (config.always.includes(id)) {
      errors.push(`rules.config: ${id} 不能同时为 always 与 resident`);
    }
  }
};

const checkAgentsLimit = (root, rules, config, errors) => {
  if (config.error) return;
  try {
    const size = agentsBodyBytes(root, rules, config);
    if (size <= 16 * 1024) return;
    const detail = config.resident
      .map((id) => {
        const rule = rules.find((item) => item.id === id);
        return rule
          ? `  - ${id}：${Buffer.byteLength(readResidentBody(root, rule), 'utf8')} 字节`
          : null;
      })
      .filter(Boolean)
      .join('\n');
    errors.push(
      `AGENTS.md 正文超过 16384 字节（当前 ${size}）。请精简 resident 规则、always 关键结论或移出内联：\n${detail}`,
    );
  } catch (error) {
    errors.push(error.message);
  }
};

export function validateRules(root, { stateDir, includeLocal = true } = {}) {
  const { rules, missing } = collectRules(root, { stateDir, includeLocal, useCache: false });
  const isLocal = (file) => file.startsWith('docs/agents.local/');
  const errors = missing
    .filter((file) => !isLocal(file))
    .map((file) => `${file}: 缺少 frontmatter`);
  const seen = new Set();
  const names = new Set();
  for (const rule of rules) {
    validateShape(rule, errors);
    const parsed = parseFrontmatter(fs.readFileSync(path.join(root, rule.path), 'utf8'));
    if (parsed) validateTopLevel(parsed.meta, rule, errors);
    if (seen.has(rule.id)) errors.push(`${rule.path}: id 重复（${rule.id}）`);
    seen.add(rule.id);
    if (rule.name && names.has(rule.name)) errors.push(`${rule.path}: name 重复（${rule.name}）`);
    if (rule.name) names.add(rule.name);
  }

  const config = readRulesConfig(root);
  if (config.error) errors.push(config.error);
  checkConfigIds(config, new Set(rules.map((rule) => rule.id)), errors);
  checkAgentsLimit(root, rules, config, errors);

  return { errors, rules };
}

export const readOptional = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

const line = (rule) =>
  `- ${rule.id} — ${String(rule.description || '')
    .replace(/\s+/g, ' ')
    .trim()}`;

const visibleRules = (rules) =>
  rules.filter((rule) => rule.scope !== 'local').sort((a, b) => a.id.localeCompare(b.id));

export const buildGateSection = (rules, config) => {
  const always = visibleRules(rules).filter((rule) => alwaysIds(config).includes(rule.id));
  if (!always.length) return '';
  const ids = always.map((rule) => `\`${rule.id}\``).join('、');
  return [
    '# 必读门禁（强制，先于一切操作）',
    '',
    '开始任何工作前必须按顺序执行，违反视为任务未完成：',
    '',
    `1. 第一条回复先输出已读清单（${ids}），再开始任何操作。`,
    '2. 用读取工具逐个读取下列文件全文（不是摘要、不是目录、不是“系统提示里已有”）：',
    ...always.map((rule) => `   - \`${rule.path}\` — 启动必读全文。`),
    '3. 上下文压缩、会话恢复或发现遗漏时，必须重新读取。',
  ].join('\n');
};

export const buildIndexSection = (rules, config) => {
  const others = visibleRules(rules).filter(
    (rule) => !alwaysIds(config).includes(rule.id) && !config.resident.includes(rule.id),
  );
  const lines = [
    '## 规则索引',
    '',
    '按需规则：按 description 判断是否与当前任务相关；命中后读取 `docs/agents/<id>.md` 全文（如 `core/函数拆分规范` → `docs/agents/core/函数拆分规范.md`），再开始改动。未命中不必通读；已内联的规则无需重复读取。',
    '',
  ];
  if (others.length) lines.push('### 按需', '', ...others.map(line));
  return lines.join('\n');
};

const AGENTS_NOTE =
  '> 生成物：由 `uilo-rules index --write` 从 `AGENTS.project.md` + `AGENTS.local.md` + 规则索引生成，勿手改；改规则源后重新生成。';

export const composeAgents = (root, rules, config, { withIndex = true } = {}) => {
  const project = readOptional(path.join(root, 'AGENTS.project.md'));
  const local = readOptional(path.join(root, 'AGENTS.local.md'));
  const gate = buildGateSection(rules, config);
  const resident = buildResidentSection(root, rules, config);
  const index = withIndex ? buildIndexSection(rules, config) : '';
  return [AGENTS_NOTE, gate, project, resident, local, index].filter(Boolean).join('\n\n') + '\n';
};

export const agentsBodyBytes = (root, rules, config) =>
  Buffer.byteLength(composeAgents(root, rules, config, { withIndex: false }), 'utf8');

export const writeAgentsIndex = (root, rules, config, file) => {
  const target = path.resolve(root, file || 'AGENTS.md');
  fs.mkdirSync(path.dirname(target), { recursive: true });
  const tmp = `${target}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, composeAgents(root, rules, config));
  fs.renameSync(tmp, target);
  return target;
};

const cmdCheck = (root, options) => {
  const indexFile = path.resolve(root, options.value('--file') || 'AGENTS.md');
  const { rules } = collectRules(root, {
    stateDir: options.stateDir,
    includeLocal: false,
    useCache: false,
  });
  const config = readRulesConfig(root);
  if (config.error) {
    console.error(config.error);
    console.error('规则索引校验：失败 1 项');
    return 1;
  }
  const actual = fs.existsSync(indexFile) ? fs.readFileSync(indexFile, 'utf8') : '';
  if (!actual) {
    console.log(`提示：${path.relative(root, indexFile)} 未生成，运行 uilo-rules index --write`);
    return 0;
  }
  if (actual !== composeAgents(root, rules, config)) {
    console.error(
      `${path.relative(root, indexFile)}: 产物与规则源不一致（运行 uilo-rules index --write）`,
    );
    console.error('规则索引校验：失败 1 项');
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
    console.error(`规则校验：失败 ${result.errors.length} 项`);
    return 1;
  }
  console.log(`规则校验：通过（${result.rules.length} 条）`);
  return 0;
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
  };
};

export function runRulesCommand(command, argv, root) {
  const options = readOptions(argv, root);
  if (command === 'index' && options.has('--write')) {
    const { rules } = collectRules(root, {
      stateDir: options.stateDir,
      includeLocal: false,
      useCache: false,
    });
    const config = readRulesConfig(root);
    if (config.error) {
      console.error(config.error);
      return 1;
    }
    const target = writeAgentsIndex(root, rules, config, options.value('--file'));
    console.log(
      `已生成规则索引：${path.relative(root, target)}（${rules.filter((rule) => rule.scope !== 'local').length} 条）`,
    );
    return 0;
  }
  if (command === 'validate') return cmdValidate(root, options);
  return cmdCheck(root, options);
}
