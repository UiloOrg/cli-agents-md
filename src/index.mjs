import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

import { loadUiloConfig } from '@uilo/config/docs';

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

const absoluteRoot = (root) => {
  const abs = path.resolve(root);
  try {
    return fs.realpathSync(abs);
  } catch {
    return abs;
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
  const prefixes = ['docs/agents/', 'docs/agents/', 'docs/agents.project/', 'docs/agents.local/'];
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

export const RULE_DOCUMENT_FILES = ['AGENTS.md', 'CLAUDE.md'];

const GLOB_MAGIC = /[*?[\]{}()]/;
const SKIPPED_GLOB_SEGMENTS = new Set([...SKIP_DIRS, 'templates']);

const normalizeGlobPattern = (value) => value.trim().replaceAll('\\', '/').replace(/^\.\//, '');

const isSafeRepoGlob = (pattern) => {
  if (!pattern || pattern.startsWith('!') || pattern.startsWith('~')) return false;
  if (path.posix.isAbsolute(pattern) || /^[A-Za-z]:\//.test(pattern)) return false;
  return !pattern.split('/').includes('..');
};

const normalizeSkillExclude = (value) => {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
};

const normalizeSkillGroups = (rawSkills) => {
  const groups = [];
  const errors = [];
  if (rawSkills === undefined) return { groups, errors };
  if (!Array.isArray(rawSkills)) {
    errors.push('uilo.config rules.skills 必须是数组');
    return { groups, errors };
  }
  const names = new Set();
  rawSkills.forEach((item, index) => {
    const prefix = `uilo.config rules.skills[${index}]`;
    const before = errors.length;
    let name;
    let glob;
    let exclude = [];
    if (typeof item === 'string') {
      const normalized = normalizeGlobPattern(item);
      name = normalized;
      glob = normalized;
    } else if (item && typeof item === 'object' && !Array.isArray(item)) {
      name = typeof item.name === 'string' ? item.name.trim() : '';
      glob = typeof item.glob === 'string' ? normalizeGlobPattern(item.glob) : '';
      const rawExclude = normalizeSkillExclude(item.exclude);
      if (
        (item.exclude !== undefined &&
          !Array.isArray(item.exclude) &&
          typeof item.exclude !== 'string') ||
        rawExclude.some((pattern) => typeof pattern !== 'string')
      ) {
        errors.push(`${prefix}.exclude 必须是 glob 字符串或字符串数组`);
      } else {
        exclude = rawExclude.map(normalizeGlobPattern);
      }
    } else {
      errors.push(`${prefix} 必须是非空 glob 字符串或 { name, glob, exclude? }`);
      return;
    }
    if (!name) errors.push(`${prefix}.name 必须是非空字符串`);
    if (!glob) errors.push(`${prefix}.glob 必须是非空字符串`);
    else if (!isSafeRepoGlob(glob)) {
      errors.push(`${prefix}.glob 必须是仓库内相对 glob 路径`);
    }
    if (name && names.has(name)) errors.push(`uilo.config rules.skills 分组名重复：${name}`);
    if (name) names.add(name);
    for (const pattern of exclude) {
      if (!isSafeRepoGlob(pattern)) {
        errors.push(`${prefix}.exclude 必须是仓库内相对 glob 路径`);
      }
    }
    if (errors.length === before && name && glob) groups.push({ name, glob, exclude });
  });
  return { groups, errors };
};

const normalizeRulesConfig = (raw) => {
  const errors = [];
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
  const skillResult = normalizeSkillGroups(raw?.skills);
  errors.push(...skillResult.errors);
  return {
    always: Array.isArray(raw?.always)
      ? raw.always.filter((id) => typeof id === 'string' && id.trim())
      : [],
    resident: Array.isArray(raw?.resident)
      ? raw.resident.filter((id) => typeof id === 'string' && id.trim())
      : [],
    outputs: outputFiles,
    skills: skillResult.groups,
    error: errors.length > 0 ? errors.join('\n') : null,
  };
};

export const readRulesConfig = (root) => {
  const loaded = loadUiloConfig(root, { fresh: true });
  if (loaded.error) {
    return {
      always: [],
      resident: [],
      outputs: ['AGENTS.md'],
      skills: [],
      error: loaded.error,
    };
  }
  return normalizeRulesConfig(loaded.config?.rules ?? {});
};

export const ruleOutputFiles = (config) =>
  Array.isArray(config?.outputs) && config.outputs.length > 0 ? config.outputs : ['AGENTS.md'];

const readResidentBody = (root, rule) => fs.readFileSync(path.join(root, rule.path), 'utf8').trim();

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

const buildResidentSection = (root, rules, config) => {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  return config.resident
    .flatMap((id) => {
      const rule = byId.get(id);
      return rule ? [residentWithMeta(readResidentBody(root, rule), rule)] : [];
    })
    .join('\n\n');
};

const alwaysIds = (config) => [...new Set(config.always)];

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

const skillGlobBaseDir = (root, glob) => {
  const segments = glob.split('/').filter(Boolean);
  const magicIndex = segments.findIndex((segment) => GLOB_MAGIC.test(segment));
  if (magicIndex >= 0) return path.resolve(root, ...segments.slice(0, magicIndex));
  const exact = path.resolve(root, glob);
  const stat = statSafe(exact);
  return stat?.isFile() ? path.dirname(exact) : exact;
};

const isExcludedSkillPath = (rel, patterns) => {
  if (patterns.length === 0) return false;
  let current = '';
  for (const part of rel.split('/')) {
    current = current ? `${current}/${part}` : part;
    if (patterns.some((pattern) => path.posix.matchesGlob(current, pattern))) return true;
  }
  return false;
};

const isInsideRoot = (rootAbs, rootReal, target) => {
  const rel = path.relative(rootAbs, target);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return false;
  let real;
  try {
    real = fs.realpathSync(target);
  } catch {
    return false;
  }
  const realRel = path.relative(rootReal, real);
  return Boolean(realRel) && !realRel.startsWith('..') && !path.isAbsolute(realRel);
};

const resolveSkillCandidate = ({ rootAbs, rootReal, matchRel, prefix, errors }) => {
  const abs = path.resolve(rootAbs, matchRel);
  if (!isInsideRoot(rootAbs, rootReal, abs)) {
    errors.push(`${prefix} 匹配路径越界仓库：${matchRel}`);
    return null;
  }
  const stat = statSafe(abs);
  if (!stat) return null;
  if (stat.isFile()) return path.basename(abs) === 'SKILL.md' ? matchRel : null;
  if (!stat.isDirectory()) return null;
  const child = path.join(abs, 'SKILL.md');
  if (!statSafe(child)?.isFile()) return null;
  if (!isInsideRoot(rootAbs, rootReal, child)) {
    errors.push(`${prefix} 匹配路径越界仓库：${matchRel}/SKILL.md`);
    return null;
  }
  return `${matchRel.replace(/\/+$/, '')}/SKILL.md`;
};

const registerSkillName = (seenNames, skill, rel, errors) => {
  if (!skill.name) return;
  if (seenNames.has(skill.name)) {
    errors.push(`${rel}: Skill name 重复（${skill.name}）`);
    return;
  }
  seenNames.set(skill.name, rel);
};

export function collectSkills(root, config = {}) {
  const rootAbs = absoluteRoot(root);
  const rootReal = rootAbs;
  const normalized = normalizeSkillGroups(config?.skills);
  const errors = [...normalized.errors];
  const groups = [];
  const seenNames = new Map();

  for (const group of normalized.groups) {
    const prefix = `rules.skills 分组 ${group.name}（${group.glob}）`;
    const baseDir = skillGlobBaseDir(rootAbs, group.glob);
    let matches;
    try {
      matches = fs.globSync(group.glob, { cwd: rootAbs });
    } catch (error) {
      errors.push(`${prefix} glob 无法解析：${error.message}`);
      continue;
    }
    const candidates = new Map();
    for (const rawMatch of matches) {
      const matchRel = normalizeGlobPattern(String(rawMatch));
      if (!matchRel) continue;
      if (
        path.posix.isAbsolute(matchRel) ||
        matchRel.split('/').includes('..') ||
        matchRel.split('/').some((segment) => SKIPPED_GLOB_SEGMENTS.has(segment))
      ) {
        continue;
      }
      const skillRel = resolveSkillCandidate({
        rootAbs,
        rootReal,
        matchRel,
        prefix,
        errors,
      });
      if (!skillRel) continue;
      if (
        isExcludedSkillPath(skillRel, group.exclude) ||
        isExcludedSkillPath(matchRel, group.exclude)
      ) {
        continue;
      }
      candidates.set(skillRel, path.resolve(rootAbs, skillRel));
    }
    if (candidates.size === 0) {
      errors.push(`${prefix} 未匹配到任何 SKILL.md`);
      continue;
    }

    const groupSkills = [];
    for (const rel of [...candidates.keys()].sort((a, b) => a.localeCompare(b))) {
      const abs = candidates.get(rel);
      const parsed = parseFrontmatter(fs.readFileSync(abs, 'utf8'));
      if (!parsed) {
        errors.push(`${rel}: 缺少 frontmatter`);
        continue;
      }
      const meta = parsed.meta ?? {};
      const skill = {
        name: meta.name,
        description:
          typeof meta.description === 'string'
            ? meta.description.replace(/\s+/g, ' ').trim()
            : meta.description,
        path: rel,
        entry: path.relative(baseDir, abs).split(path.sep).join('/'),
      };
      validateShape(skill, errors);
      validateTopLevel(meta, skill, errors);
      registerSkillName(seenNames, skill, rel, errors);
      groupSkills.push(skill);
    }
    if (groupSkills.length > 0) {
      groupSkills.sort(
        (a, b) =>
          String(a.name ?? '').localeCompare(String(b.name ?? '')) || a.path.localeCompare(b.path),
      );
      groups.push({
        name: group.name,
        glob: group.glob,
        baseDir,
        skills: groupSkills,
      });
    }
  }

  return { groups, errors };
}

const validateSkillDeclarations = (root, config, errors) => {
  if (config.error) return;
  errors.push(...collectSkills(root, config).errors);
};

const checkConfigIds = (config, errors) => {
  for (const id of config.resident) {
    if (config.always.includes(id)) {
      errors.push(`uilo.config rules: ${id} 不能同时为 always 与 resident`);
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
      `规则文档正文超过 16384 字节（当前 ${size}）。请精简 resident 规则、always 关键结论或移出内联：\n${detail}`,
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
  validateSkillDeclarations(root, config, errors);
  checkConfigIds(config, errors);
  checkAgentsLimit(root, rules, config, errors);

  return { errors, rules };
}

const readOptional = (file) => {
  try {
    return fs.readFileSync(file, 'utf8').trim();
  } catch {
    return '';
  }
};

const visibleRules = (rules) =>
  rules.filter((rule) => rule.scope !== 'local').sort((a, b) => a.id.localeCompare(b.id));

const relativeRuleId = (rootAbs, rule, baseDir) =>
  path
    .relative(baseDir, path.resolve(rootAbs, rule.path))
    .split(path.sep)
    .join('/')
    .replace(/\.md$/, '');

const buildGateSection = (root, rules, config) => {
  const always = visibleRules(rules).filter((rule) => alwaysIds(config).includes(rule.id));
  if (!always.length) return '';
  const ids = always.map((rule) => `\`${rule.id}\``).join('、');
  return [
    '# 必读门禁（强制，先于一切操作）',
    '',
    '开始任何工作前必须按顺序执行，违反视为任务未完成：',
    '',
    `> 基准目录：\`${absoluteRoot(root)}\``,
    '',
    `1. 第一条回复先输出已读清单（${ids}），再开始任何操作。`,
    '2. 用读取工具逐个读取下列文件全文（不是摘要、不是目录、不是“系统提示里已有”）：',
    ...always.map((rule) => `   - \`${rule.path}\` — 启动必读全文。`),
    '3. 上下文压缩、会话恢复或发现遗漏时，必须重新读取。',
  ].join('\n');
};

const ruleIndexGroups = (root, rules, config) => {
  const rootAbs = absoluteRoot(root);
  const others = visibleRules(rules).filter(
    (rule) => !alwaysIds(config).includes(rule.id) && !config.resident.includes(rule.id),
  );
  const definitions = [
    {
      scope: 'public',
      title: '公共规则',
      baseDir: isRulesRepo(root) ? rootAbs : path.join(rootAbs, 'docs', 'agents'),
    },
    {
      scope: 'project',
      title: '项目规则',
      baseDir: path.join(rootAbs, 'docs', 'agents.project'),
    },
  ];
  return definitions
    .map((definition) => {
      const entries = others.filter((rule) => rule.scope === definition.scope);
      return {
        title: definition.title,
        baseDir: definition.baseDir,
        entries: entries.map((rule) => ({
          id: relativeRuleId(rootAbs, rule, definition.baseDir),
          description: String(rule.description || '')
            .replace(/\s+/g, ' ')
            .trim(),
        })),
      };
    })
    .filter((group) => group.entries.length > 0);
};

const buildIndexSection = (root, rules, config) => {
  const groups = ruleIndexGroups(root, rules, config);
  const sections = groups.map((group) =>
    [
      `### ${group.title}`,
      '',
      `> 基准目录：\`${group.baseDir}\``,
      '',
      ...group.entries.map((entry) => `- \`${entry.id}\` — ${entry.description}`),
    ].join('\n'),
  );
  return [
    '## 规则索引',
    '',
    '按需规则：按 description 判断是否与当前任务相关；命中后读取对应基准目录下相对路径 `.md` 全文（如公共规则 `core/函数拆分规范` → `<基准目录>/core/函数拆分规范.md`），再开始改动。未命中不必通读；已内联的规则无需重复读取。',
    ...sections.flatMap((section) => ['', section]),
  ].join('\n');
};

const buildSkillIndexSection = (root, config) => {
  const { groups } = collectSkills(root, config);
  if (groups.length === 0) return '';
  const sections = groups.map((group) =>
    [
      `### ${group.name}`,
      '',
      `> 基准目录：\`${group.baseDir}\``,
      '',
      ...group.skills.map(
        (skill) =>
          `- \`${skill.name}\` — ${String(skill.description ?? '')
            .replace(/\s+/g, ' ')
            .trim()}\n  - 入口：\`${skill.entry}\``,
      ),
    ].join('\n'),
  );
  return [
    '## Skill 索引（按需）',
    '',
    '按 description 判断是否与当前任务相关；命中后读取对应基准目录下 `SKILL.md` 全文及其资源，未命中不必通读。',
    ...sections.flatMap((section) => ['', section]),
  ].join('\n');
};

const AGENTS_NOTE =
  '> 生成物：由 `uilo-rules build` 从 `AGENTS.project.md` + `AGENTS.local.md` + 规则索引生成，勿手改；改规则源后运行 `uilo-rules build` 重建。';

export const composeAgents = (root, rules, config, { withIndex = true } = {}) => {
  const project = readOptional(path.join(root, 'AGENTS.project.md'));
  const local = readOptional(path.join(root, 'AGENTS.local.md'));
  const gate = buildGateSection(root, rules, config);
  const resident = buildResidentSection(root, rules, config);
  const index = withIndex
    ? [buildIndexSection(root, rules, config), buildSkillIndexSection(root, config)]
        .filter(Boolean)
        .join('\n\n')
    : '';
  return [AGENTS_NOTE, gate, project, resident, local, index].filter(Boolean).join('\n\n') + '\n';
};

export const agentsBodyBytes = (root, rules, config) =>
  Buffer.byteLength(composeAgents(root, rules, config, { withIndex: false }), 'utf8');

export const buildRuleDocuments = (root, rules, config, { dryRun = false, files } = {}) => {
  const preflight = [
    ...(config?.error ? [config.error] : []),
    ...collectSkills(root, config).errors,
  ];
  if (preflight.length > 0) {
    throw new Error([...new Set(preflight)].join('\n'));
  }
  const targets = [...new Set(files?.length ? files : ruleOutputFiles(config))];
  const content = composeAgents(root, rules, config);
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
