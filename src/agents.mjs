#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

import { createRulesCli } from './cli-i18n.mjs';
import {
  buildRuleDocuments,
  collectRules,
  collectSkills,
  composeAgents,
  readRulesConfig,
  ruleOutputFiles,
} from './index.mjs';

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

const declaredPaths = (repo) => {
  const file = path.join(repo, '.gitmodules');
  if (!fs.existsSync(file)) return new Set();
  return new Set(
    [...fs.readFileSync(file, 'utf8').matchAll(/^\s*path\s*=\s*(.+)$/gm)].map((m) => m[1].trim()),
  );
};

const checkStandaloneMounts = (repo, rel, fail) => {
  const declared = declaredPaths(repo);
  const agentsDir = path.join(repo, 'docs', 'agents');
  for (const entry of fs.readdirSync(agentsDir, { withFileTypes: true })) {
    if (entry.name === 'AGENTS.md') continue;
    const abs = path.join(agentsDir, entry.name);
    let stat;
    try {
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    if (!stat.isDirectory()) continue;
    const posix = `docs/agents/${entry.name}`;
    if (!declared.has(posix)) fail(`${rel}/${posix} 未在 .gitmodules 注册为规则 submodule`);
  }
};

const checkRuleScripts = (pkg, rel, fail) => {
  const deps = { ...pkg.dependencies, ...pkg.devDependencies };
  if (!deps['@uilo/config']) {
    fail(`${rel} 缺少 devDependency @uilo/config（独立 clone 无法校验规则）`);
  }
  const scripts = Object.values(pkg.scripts || {});
  if (!scripts.some((value) => /uilo-rules|node\s+src\/cli\.mjs/.test(String(value)))) {
    fail(`${rel} 缺少 scripts.test:rules / rules:check（uilo-rules）`);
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

const syncAgentsFile = ({ repo, rel, rules, config, ctx }) => {
  const { options, fail, actions, fixes } = ctx;
  const expected = composeAgents(repo, rules, config);
  for (const file of ruleOutputFiles(config)) {
    const target = path.join(repo, file);
    const actual = fs.existsSync(target) ? fs.readFileSync(target, 'utf8') : '';
    if (actual === expected) continue;
    const relFile = rel === '.' ? file : `${rel}/${file}`;
    if (options.mode === 'check') {
      fail(`${relFile} ${actual ? '产物与规则源不一致' : '缺少产物（运行 uilo-rules build）'}`);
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
};

/** 通用运行约定由规则层提供，子仓 project 只写差异；命中模板行即视为违规。 */
const PROJECT_TEMPLATE_PATTERNS = [
  /^-\s*(?:本包不依赖父仓|构建与校验：|全量门禁：|文档：|依赖从 .*(?:npm\.pkg\.github\.com|localhost:4873)|GitHub 操作现取|测试放 `tests\/`，使用 Vitest Browser Mode)/m,
  /^-\s*`docs\/agents\/(?:core|testing|frontend|security|identity|release|desktop|api)\/[^`]+`(?:（必读[^）]*）)?$/m,
  /^-\s*`docs\/agents\/core\/规则体系\.md`/m,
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
    checkStandaloneMounts(repo, rel, fail);
    checkProjectDiffOnly(repo, rel, fail);
  }
  const { rules } = collectRules(repo, { useCache: false });
  if (rules.length === 0) {
    fail(`${rel} 未解析到规则（检查 docs/agents 挂载）`);
    return null;
  }
  if (ctx.validate && !fs.existsSync(path.join(repo, 'AGENTS.project.md'))) {
    warn(`${rel} 缺少 AGENTS.project.md（可选），仅生成规则索引`);
  }
  const config = readRulesConfig(repo);
  if (config.error) {
    fail(`${rel}: ${config.error}`);
    return null;
  }
  const skills = collectSkills(repo, config);
  if (skills.errors.length > 0) {
    for (const message of skills.errors) fail(`${rel}: ${message}`);
    return null;
  }
  return { rules, config };
};

const syncRepo = (repo, rel, ctx) => {
  if (!fs.existsSync(path.join(repo, 'docs', 'agents'))) return;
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
  lenient = false,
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
    const failForRepo = rel === '.' || !lenient ? fail : warn;
    syncRepo(path.resolve(root, rel), rel, {
      options: { mode, dryRun },
      validate,
      fail: failForRepo,
      warn,
      actions,
      fixes,
    });
  }

  if (strict) {
    failures.push(...warnings);
    warnings.length = 0;
  }
  return { failures, warnings, actions, fixes };
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  const { i18n } = createRulesCli(process.argv.slice(2));
  const t = (key, params) => i18n.format(key, params);
  const args = new Set(process.argv.slice(2));
  const mode = args.has('--check') ? 'check' : 'write';
  const dryRun = args.has('--dry-run');
  const strict = args.has('--strict');
  const lenient = args.has('--lenient');
  const result = runAgents({ root: process.cwd(), mode, dryRun, strict, lenient });

  for (const action of result.actions) {
    console.log(dryRun ? t('cli.rules.dryRun', { action }) : action);
  }
  for (const warning of result.warnings) console.log(t('cli.rules.warn', { message: warning }));
  for (const failure of result.failures) console.error(t('cli.rules.fail', { message: failure }));

  const title =
    mode === 'check' ? t('cli.rules.agentsDirectCheck') : t('cli.rules.agentsDirectWrite');
  console.log(
    `\n${t('cli.rules.summaryWithActions', {
      title,
      status: result.failures.length === 0 ? t('cli.rules.passed') : t('cli.rules.failed'),
      failures: result.failures.length,
      warnings: result.warnings.length,
      actions: result.actions.length,
    })}`,
  );
  if (result.failures.length > 0) process.exit(1);
}
