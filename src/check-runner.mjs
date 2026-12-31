import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import { discoverRuleRoots, runAgents } from './agents.mjs';
import { checkI18n } from './i18n.mjs';
import {
  collectRuleSources,
  composeAgents,
  composeAuxiliaryIndexes,
  readRulesConfig,
  ruleOutputFiles,
  validateRules,
} from './index.mjs';
import { isMinimalAgentsBootstrap, runRulesCheck } from './rules-check.mjs';
import { checkSubComponents } from './sub-components.mjs';

export const CHECK_FACETS = [
  'rules',
  'agents',
  'bootstrap',
  'components',
  'i18n',
  'sub-components',
];

const UI_CATEGORIES = ['basic', 'form', 'feedback', 'layout', 'navigation', 'overlay', 'data'];
const FALLBACK_MESSAGES = {
  'cli.rules.ruleIndexHint': 'Hint: {file} is not generated; run uilo-agents-md build',
  'cli.rules.ruleIndexOutdated':
    '{file}: output differs from rule sources (run uilo-agents-md build)',
};

const fallbackTranslate = (key, params = {}) =>
  Object.entries(params).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, String(value)),
    FALLBACK_MESSAGES[key] ?? key,
  );

export class UsageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'UsageError';
    this.exitCode = 2;
  }
}

const createDiagnostic = (code, severity, message, extra = {}) => ({
  code,
  severity,
  message,
  ...extra,
});

const toDiagnostics = (code, severity, messages) =>
  messages.map((message) => createDiagnostic(code, severity, message));

const parseFacetList = (raw, label) => {
  if (raw === undefined || raw === null || raw === '') return [];
  const values = (Array.isArray(raw) ? raw : String(raw).split(','))
    .map((item) => String(item).trim())
    .filter(Boolean);
  if (values.length === 0) throw new UsageError(`Option ${label} requires at least one facet.`);
  const facets = [...new Set(values)];
  const unknown = facets.filter((facet) => !CHECK_FACETS.includes(facet));
  if (unknown.length > 0) {
    throw new UsageError(
      `Unknown facet(s) for ${label}: ${unknown.join(', ')}. Available: ${CHECK_FACETS.join(', ')}`,
    );
  }
  return facets;
};

const isComponentDir = (root) => {
  try {
    return Boolean(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).uilo?.name);
  } catch {
    return false;
  }
};

const exists = (file) => fs.existsSync(file);

const hasKitWorkspace = (root) =>
  isComponentDir(root) ||
  UI_CATEGORIES.some((category) => exists(path.join(root, 'packages', category))) ||
  exists(path.join(root, 'packages', 'kit', 'packages'));

const defaultFacets = (root) => {
  const facets = ['rules', 'agents', 'components', 'i18n'];
  if (hasKitWorkspace(root)) facets.push('sub-components');
  return facets;
};

export const resolveFacets = ({ root, only, skip } = {}) => {
  const onlyList = parseFacetList(only, '--only');
  const skipList = parseFacetList(skip, '--skip');
  if (onlyList.length > 0) {
    const overlap = onlyList.filter((facet) => skipList.includes(facet));
    if (overlap.length > 0) {
      throw new UsageError(`Facet(s) cannot be both included and skipped: ${overlap.join(', ')}`);
    }
    return CHECK_FACETS.filter((facet) => onlyList.includes(facet) && !skipList.includes(facet));
  }
  return defaultFacets(root).filter((facet) => !skipList.includes(facet));
};

const splitCategories = (raw) =>
  String(raw ?? '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);

const checkRulesFacet = ({ root }) => {
  const diagnostics = [];
  const validation = validateRules(root);
  diagnostics.push(...toDiagnostics('rules/validation', 'error', validation.errors));
  const { failures, warnings } = runRulesCheck({ root });
  diagnostics.push(...toDiagnostics('rules/structure', 'error', failures));
  diagnostics.push(...toDiagnostics('rules/structure', 'warning', warnings));
  return { diagnostics };
};

const checkRootAgents = ({ root, translate }) => {
  const diagnostics = [];
  const config = readRulesConfig(root);
  if (config.error) {
    diagnostics.push(createDiagnostic('agents/config', 'error', config.error));
    return diagnostics;
  }
  const scan = collectRuleSources(root, config, { useCache: false });
  if (scan.errors.length > 0) {
    diagnostics.push(
      ...scan.errors.map((message) => createDiagnostic('agents/sources', 'error', message)),
    );
    return diagnostics;
  }
  const expected = composeAgents(root, scan.entries, config);
  for (const file of ruleOutputFiles(config)) {
    const target = path.resolve(root, file);
    const rel = path.relative(root, target).split(path.sep).join('/') || file;
    const actual = exists(target) ? fs.readFileSync(target, 'utf8') : '';
    if (actual === expected || isMinimalAgentsBootstrap(actual)) continue;
    const key = actual ? 'cli.rules.ruleIndexOutdated' : 'cli.rules.ruleIndexHint';
    diagnostics.push(
      createDiagnostic(
        actual ? 'agents/outdated' : 'agents/missing',
        'error',
        translate(key, { file: rel }),
        {
          path: rel,
          fixable: true,
        },
      ),
    );
  }
  for (const item of composeAuxiliaryIndexes(root, scan.auxiliaryGroups)) {
    const actual = exists(item.absPath) ? fs.readFileSync(item.absPath, 'utf8') : '';
    if (actual === item.content) continue;
    const key = actual ? 'cli.rules.ruleIndexOutdated' : 'cli.rules.ruleIndexHint';
    diagnostics.push(
      createDiagnostic(
        actual ? 'agents/auxiliary-outdated' : 'agents/auxiliary-missing',
        'error',
        translate(key, { file: item.path }),
        {
          path: item.path,
          fixable: true,
        },
      ),
    );
  }
  return diagnostics;
};

const checkAgentsFacet = ({ root, options, translate }) => {
  const diagnostics = checkRootAgents({ root, translate });
  if (!options.workspace || discoverRuleRoots(root).length === 0) {
    return { diagnostics };
  }
  const { failures, warnings } = runAgents({
    root,
    mode: 'check',
    skipRoot: true,
  });
  diagnostics.push(...toDiagnostics('agents/workspace', 'error', failures));
  diagnostics.push(...toDiagnostics('agents/workspace', 'warning', warnings));
  return { diagnostics };
};

const checkBootstrapFacet = ({ root }) => {
  const diagnostics = [];
  const config = readRulesConfig(root);
  if (config.error) {
    diagnostics.push(createDiagnostic('bootstrap/config', 'error', config.error));
    return diagnostics;
  }
  if (config.minimalBootstrap === false) return { diagnostics };
  for (const file of ruleOutputFiles(config)) {
    let staged;
    try {
      staged = execFileSync('git', ['show', `:${file}`], {
        cwd: root,
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'ignore'],
      });
    } catch {
      continue;
    }
    if (!isMinimalAgentsBootstrap(staged)) {
      diagnostics.push(
        createDiagnostic(
          'bootstrap/staged',
          'error',
          `${file} 暂存内容必须保持最小引导模板，不能提交构建生成的完整规则内容`,
          { path: file },
        ),
      );
    }
  }
  return { diagnostics };
};

const checkComponentDir = (target, diagnostics) => {
  for (const required of ['AGENTS.md', 'tests']) {
    if (!exists(path.join(target.dir, required))) {
      diagnostics.push(
        createDiagnostic('components/structure', 'error', `${target.label} 缺少 ${required}`, {
          path: path.relative(process.cwd(), target.dir) || '.',
        }),
      );
    }
  }
  const enCatalog = path.join(target.dir, 'src/i18n/en-US.json');
  const examplesDir = path.join(target.dir, 'examples');
  if (!exists(enCatalog) || !exists(examplesDir)) return;
  for (const file of fs.readdirSync(examplesDir)) {
    if (!file.endsWith('.vue') || file.endsWith('.en-US.vue')) continue;
    const text = fs.readFileSync(path.join(examplesDir, file), 'utf8');
    if (!/[\u4e00-\u9fff]/.test(text)) continue;
    const english = file.replace(/\.vue$/, '.en-US.vue');
    if (!exists(path.join(examplesDir, english))) {
      diagnostics.push(
        createDiagnostic(
          'components/examples',
          'error',
          `${target.label}/examples/${file} 含中文文案但缺少 ${english}`,
        ),
      );
    }
  }
};

const findCategoryDir = (root, category) =>
  [
    path.join(root, 'packages', category),
    path.join(root, 'packages', 'kit', 'packages', category),
  ].find((dir) => exists(dir));

const componentDirectories = (root, categories) => {
  if (isComponentDir(root)) return [{ dir: root, label: path.basename(root) }];
  const names = categories.length > 0 ? categories : hasKitWorkspace(root) ? UI_CATEGORIES : [];
  return names.flatMap((category) => {
    const categoryDir = findCategoryDir(root, category);
    if (!categoryDir) return [];
    return fs
      .readdirSync(categoryDir, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => ({
        dir: path.join(categoryDir, entry.name),
        label: `${category}/${entry.name}`,
      }));
  });
};

const checkComponentsFacet = ({ root, options }) => {
  const diagnostics = [];
  const categories = splitCategories(options.categories);
  for (const target of componentDirectories(root, categories)) {
    checkComponentDir(target, diagnostics);
  }
  return { diagnostics };
};

const checkI18nFacet = ({ root }) => {
  const failures = [];
  const component = isComponentDir(root);
  const count = checkI18n({
    root,
    component,
    report: (message) => failures.push(message),
  });
  return {
    diagnostics: toDiagnostics('i18n/failure', 'error', failures),
    stats: { i18n: count },
  };
};

const checkSubComponentsFacet = ({ root }) => {
  const failures = [];
  const component = isComponentDir(root);
  const count = checkSubComponents({
    root,
    component,
    requireSpec: !component,
    report: (message) => failures.push(message),
  });
  return {
    diagnostics: toDiagnostics('sub-components/failure', 'error', failures),
    stats: { 'sub-components': count },
  };
};

const FACET_RUNNERS = {
  rules: checkRulesFacet,
  agents: checkAgentsFacet,
  bootstrap: checkBootstrapFacet,
  components: checkComponentsFacet,
  i18n: checkI18nFacet,
  'sub-components': checkSubComponentsFacet,
};

const promoteWarnings = (diagnostics) =>
  diagnostics.map((item) => (item.severity === 'warning' ? { ...item, severity: 'error' } : item));

export const runCheck = ({
  root,
  facets,
  only,
  skip,
  options = {},
  translate = fallbackTranslate,
}) => {
  const selected = facets ?? resolveFacets({ root, only, skip });
  const ctx = { root, options, translate };
  const diagnostics = [];
  const stats = {};
  for (const facet of selected) {
    const result = FACET_RUNNERS[facet](ctx);
    diagnostics.push(...result.diagnostics);
    Object.assign(stats, result.stats ?? {});
  }
  return {
    facets: selected,
    diagnostics: options.strict ? promoteWarnings(diagnostics) : diagnostics,
    stats,
  };
};

export const runBuild = ({ root, options = {} }) => {
  const result = runAgents({
    root,
    mode: 'write',
    dryRun: Boolean(options.dryRun),
    workspace: Boolean(options.workspace),
    validate: false,
  });
  const diagnostics = [
    ...result.warnings.map((message) => createDiagnostic('agents/build', 'warning', message)),
    ...result.failures.map((message) => createDiagnostic('agents/build', 'error', message)),
  ];
  return { facets: [], diagnostics, stats: {}, fixes: result.fixes };
};
