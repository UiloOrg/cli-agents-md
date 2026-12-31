import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildRuleDocuments,
  collectRuleSources,
  composeAgents,
  composeAuxiliaryIndexes,
  isRulesRepo,
  readRulesConfig,
  ruleBodyLimitError,
  ruleOutputFiles,
} from './index.mjs';
import {
  checkRuleMountRegistrations,
  checkWorkspaceRuleCoverage,
  isMinimalAgentsBootstrap,
} from './rules-check.mjs';

export const discoverRuleRoots = (root, { maxDepth = 6 } = {}) => {
  const found = [];
  const walk = (dir, depth) => {
    if (depth > maxDepth || !fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory() || entry.name === 'node_modules' || entry.name === '.git') continue;
      const sub = path.join(dir, entry.name);
      if (entry.name === 'dist' || entry.name === 'coverage') continue;
      if (entry.name === 'docs' && !fs.existsSync(path.join(sub, 'package.json'))) continue;
      if (
        fs.existsSync(path.join(sub, 'docs', 'agents')) &&
        fs.existsSync(path.join(sub, '.git'))
      ) {
        found.push(path.relative(root, sub).split(path.sep).join('/'));
      }
      walk(sub, depth + 1);
    }
  };
  walk(path.join(root, 'packages'), 0);
  return found;
};

const readJson = (file) => {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
};

const checkRuleScripts = (pkg, rel, fail) => {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (!deps['@uilo/config']) {
    fail(`${rel} 缺少 devDependency @uilo/config（独立 clone 无法校验规则）`);
  }
  const scripts = Object.values(pkg.scripts || {});
  if (!scripts.some((value) => /uilo-agents-md|node\s+src\/cli\.mjs/.test(String(value)))) {
    fail(`${rel} 缺少 scripts.test:rules / rules:check（uilo-agents-md）`);
  }
};

const checkPackage = (repo, rel, fail, warn) => {
  if (rel === 'packages/cli/packages/config') return;
  const pkgFile = path.join(repo, 'package.json');
  if (!fs.existsSync(pkgFile)) {
    if (!fs.existsSync(path.join(repo, 'Cargo.toml')))
      fail(`${rel} 缺少 package.json / Cargo.toml`);
    return;
  }
  const pkg = readJson(pkgFile);
  if (!pkg) {
    fail(`${rel}/package.json 无法解析`);
    return;
  }
  checkRuleScripts(pkg, rel, fail);
  if (!fs.existsSync(path.join(repo, 'pnpm-lock.yaml'))) {
    warn(`${rel} 缺少 pnpm-lock.yaml（发布前须补齐）`);
  }
};

const runGit = (repo, args) =>
  spawnSync('git', args, { cwd: repo, encoding: 'utf8', timeout: 15000 });

const readMinimalBootstrapWorktreeState = (repo, file) => {
  const top = runGit(repo, ['rev-parse', '--show-toplevel']);
  if (top.status !== 0) return null;
  const repoReal = fs.realpathSync(repo);
  const topReal = fs.realpathSync(top.stdout.trim());
  if (repoReal !== topReal) return null;
  const listed = runGit(repo, ['ls-files', '-v', '--', file]);
  if (listed.status !== 0) return null;
  const line = listed.stdout.split(/\r?\n/).find((item) => item.trim());
  if (!line) return null;
  const indexed = runGit(repo, ['show', `:${file}`]);
  if (indexed.status !== 0 || !isMinimalAgentsBootstrap(indexed.stdout)) return null;
  return { skipWorktree: /^S\s/.test(line) };
};

const syncMinimalBootstrapWorktree = ({ repo, rel, file, config, options, fail }) => {
  if (options.mode === 'check' || options.dryRun) return;
  const state = readMinimalBootstrapWorktreeState(repo, file);
  if (!state) return;
  const enabled = config.minimalBootstrap !== false;
  if (enabled && state.skipWorktree) return;
  if (!enabled && !state.skipWorktree) return;
  const action = enabled ? '--skip-worktree' : '--no-skip-worktree';
  const result = runGit(repo, ['update-index', action, '--', file]);
  if (result.status !== 0) {
    const relFile = rel === '.' ? file : `${rel}/${file}`;
    const detail = (result.stderr || result.stdout || '').trim();
    fail(`${relFile} 无法执行 git update-index ${action}${detail ? `：${detail}` : ''}`);
  }
};

const syncAgentsFile = ({ repo, rel, rules, config, inlineBlocks, auxiliaryGroups, ctx }) => {
  const { options, fail, actions, fixes } = ctx;
  const limitError = ruleBodyLimitError(repo, rules, config, inlineBlocks);
  if (limitError) {
    fail(rel === '.' ? limitError : `${rel}: ${limitError}`);
    return;
  }
  const outputFiles = ruleOutputFiles(config);
  for (const file of outputFiles) {
    syncMinimalBootstrapWorktree({ repo, rel, file, config, options, fail });
  }
  const expected = composeAgents(repo, rules, config);
  for (const file of outputFiles) {
    const target = path.join(repo, file);
    const actual = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (actual === expected) continue;
    if (options.mode === 'check' && isMinimalAgentsBootstrap(actual)) continue;
    const relFile = rel === '.' ? file : `${rel}/${file}`;
    if (options.mode === 'check') {
      fail(`${relFile} ${actual ? '产物与规则源不一致' : '缺少产物（运行 uilo-agents-md build）'}`);
      continue;
    }
    const plans = buildRuleDocuments(repo, rules, config, {
      dryRun: options.dryRun,
      files: [file],
    });
    if (plans.length === 0) continue;
    actions.push(`${actual ? '更新' : '写入'}规则文档 ${relFile}`);
    fixes.push(
      ...plans.map((plan) => ({
        ...plan,
        path: rel === '.' ? plan.path : `${rel}/${plan.path}`,
      })),
    );
  }
  const auxiliary = composeAuxiliaryIndexes(repo, auxiliaryGroups ?? []);
  const staleAuxiliary = [];
  for (const item of auxiliary) {
    const actual = fs.existsSync(item.absPath) ? fs.readFileSync(item.absPath, 'utf8') : '';
    if (actual === item.content) continue;
    const relFile = rel === '.' ? item.path : `${rel}/${item.path}`;
    if (options.mode === 'check') {
      fail(`${relFile} ${actual ? '索引与规则源不一致' : '缺少索引（运行 uilo-agents-md build）'}`);
      continue;
    }
    staleAuxiliary.push({ actual, relFile });
  }
  if (options.mode !== 'check' && staleAuxiliary.length > 0) {
    const plans = buildRuleDocuments(repo, rules, config, {
      dryRun: options.dryRun,
      files: ruleOutputFiles(config),
    });
    if (plans.length === 0) return;
    for (const plan of plans) {
      const relFile = rel === '.' ? plan.path : `${rel}/${plan.path}`;
      actions.push(`${plan.action === 'write' ? '写入' : '更新'}规则索引 ${relFile}`);
    }
    fixes.push(
      ...plans.map((plan) => ({
        ...plan,
        path: rel === '.' ? plan.path : `${rel}/${plan.path}`,
      })),
    );
  }
};

/** 通用运行约定由规则层提供，子仓 project 只写差异；命中模板行即视为违规。 */
const PROJECT_TEMPLATE_PATTERNS = [
  /^-\s*(?:本包不依赖父仓|构建与校验：|全量门禁：|文档：|依赖从 .*(?:npm\.pkg\.github\.com|localhost:4873)|GitHub 操作现取|测试放 `tests\/`，使用 Vitest Browser Mode)/m,
  /^-\s*`docs\/agents\/(?:core|testing|frontend|security|identity|release|desktop|api)\/[^`]+`(?:（必读[^）]*）)?$/m,
  /^-\s*`docs\/agents\/core\/document-system\.md`/m,
];

const checkProjectDiffOnly = (repo, rel, fail) => {
  // 只有 kit 叶子子仓（组件/基础库）适用“只写差异”；运行时/CLI 等父仓允许项目规则。
  if (!rel.startsWith('packages/kit/packages/')) return;
  const file = path.join(repo, 'AGENTS.project.md');
  if (!fs.existsSync(file)) return;
  const text = fs.readFileSync(file, 'utf8');
  if (PROJECT_TEMPLATE_PATTERNS.some((re) => re.test(text))) {
    fail(
      `${rel}/AGENTS.project.md 含通用模板内容：子仓只写本仓差异，命令/文档生成/依赖源/必读清单/规则加载由规则层提供`,
    );
  }
};

const loadRepoSettings = ({ repo, rel, ctx }) => {
  const { fail, warn } = ctx;
  if (rel !== '.' && ctx.validate) {
    checkPackage(repo, rel, fail, warn);
    checkProjectDiffOnly(repo, rel, fail);
  }
  if (ctx.validate) {
    for (const message of checkRuleMountRegistrations(repo, rel)) fail(message);
  }
  const config = readRulesConfig(repo);
  if (config.error) {
    fail(`${rel}: ${config.error}`);
    return null;
  }
  const scan = collectRuleSources(repo, config, { useCache: false });
  if (scan.errors.length > 0) {
    for (const message of scan.errors) fail(`${rel}: ${message}`);
    return null;
  }
  const { entries: rules, inlineBlocks, auxiliaryGroups } = scan;
  if (rules.length === 0 && inlineBlocks.length === 0) {
    if (rel !== '.') return null;
    fail(`${rel} 未解析到规则（检查 docs/agents 挂载）`);
    return null;
  }
  if (ctx.validate && !fs.existsSync(path.join(repo, 'AGENTS.project.md'))) {
    warn(`${rel} 缺少 AGENTS.project.md（可选），仅生成按需索引`);
  }
  return { rules, config, inlineBlocks, auxiliaryGroups };
};

const syncRepo = (repo, rel, ctx) => {
  const hasMountedRules = fs.existsSync(path.join(repo, 'docs', 'agents'));
  if (!hasMountedRules && !isRulesRepo(repo)) return;
  const loaded = loadRepoSettings({ repo, rel, ctx });
  if (!loaded) return;
  const payload = { repo, rel, ...loaded, ctx };
  syncAgentsFile(payload);
};

export function runAgents({
  root,
  mode = 'write',
  dryRun = false,
  strict = false,
  skipRoot = false,
  workspace = true,
  validate = true,
} = {}) {
  const failures = [];
  const warnings = [];
  const actions = [];
  const fixes = [];
  const fail = (message) => failures.push(message);
  const warn = (message) => warnings.push(message);
  const repos = [...(skipRoot ? [] : ['.']), ...(workspace ? discoverRuleRoots(root) : [])];

  for (const rel of repos) {
    syncRepo(path.resolve(root, rel), rel, {
      options: { mode, dryRun },
      validate,
      fail,
      warn,
      actions,
      fixes,
    });
  }

  if (strict) {
    failures.push(...warnings);
    warnings.length = 0;
  }
  if (workspace) {
    for (const message of checkWorkspaceRuleCoverage(
      root,
      repos.map((rel) => path.resolve(root, rel)),
    )) {
      fail(message);
    }
  }

  return { failures, warnings, actions, fixes };
}
