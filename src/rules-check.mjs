#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createRulesCli } from './cli-i18n.mjs';
import {
  agentsBodyBytes,
  collectRuleSources,
  DEFAULT_RULE_LIMIT,
  isRulesRepo,
  readRulesConfig,
  ruleOutputFiles,
  RULE_THEME_NAMES,
} from './index.mjs';

export const headerKeys = ['适用：', '必读级别：', '验证：'];

export function agentsBodyBytesForReport(root, rules, config) {
  return agentsBodyBytes(root, rules, config);
}

const readThemeFiles = (themeDir) =>
  fs
    .readdirSync(themeDir)
    .filter((name) => name.endsWith('.md') && name !== 'README.md' && name !== 'AGENTS.md');

export const GITHUB_TOKEN_SERVICE = 'uilo-github-mcp';

const TEXT_EXTS = new Set([
  '.md',
  '.mdx',
  '.ts',
  '.tsx',
  '.mts',
  '.cts',
  '.js',
  '.jsx',
  '.mjs',
  '.cjs',
  '.json',
  '.vue',
  '.yml',
  '.yaml',
  '.sh',
  '.bash',
  '.zsh',
  '.txt',
  '.toml',
]);
const SKIP_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  '.vitepress',
  '.turbo',
  '.cache',
]);
const MAX_SCAN_BYTES = 1024 * 1024;
const TOKEN_PATTERNS = [/github_pat_[A-Za-z0-9_]{20,}/, /gh[pousr]_[A-Za-z0-9]{30,}/];

function* walkTextFiles(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isSymbolicLink()) continue;
    const abs = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) yield* walkTextFiles(abs);
      continue;
    }
    if (!entry.isFile()) continue;
    const ext = path.extname(entry.name).toLowerCase();
    if (TEXT_EXTS.has(ext) || entry.name.startsWith('.env')) yield abs;
  }
}

export function checkPlaintextTokens(root, fail) {
  for (const abs of walkTextFiles(root)) {
    let stat;
    try {
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    if (stat.size > MAX_SCAN_BYTES) continue;
    let text;
    try {
      text = fs.readFileSync(abs, 'utf8');
    } catch {
      continue;
    }
    for (const [index, line] of text.split('\n').entries()) {
      if (TOKEN_PATTERNS.some((re) => re.test(line))) {
        // 只报位置，绝不回显疑似凭据内容
        fail(
          `${path.relative(root, abs)}:${index + 1} 出现疑似明文 GitHub token（须存入 Keychain ${GITHUB_TOKEN_SERVICE} 或环境变量）`,
        );
        break;
      }
    }
  }
}

export const isMinimalAgentsBootstrap = (text) =>
  text.includes('[BOOTSTRAP.md](./BOOTSTRAP.md)') &&
  text.includes('本文件是受版本控制的初始化引导');

export function checkGithubTokenRule(root, fail, file = path.join(root, 'AGENTS.md')) {
  const agents = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  // 子仓 AGENTS.md / CLAUDE.md 是生成物，内容由 sources 扫描与 inline/索引决定；结论只校验在手写规则源上。
  const generated = agents.includes('生成物：由 `uilo-agents-md');
  if (
    !generated &&
    !isMinimalAgentsBootstrap(agents) &&
    !agents.includes(`security find-generic-password -s ${GITHUB_TOKEN_SERVICE} -w`)
  ) {
    fail(
      `${path.basename(file)} 缺少 GitHub token 获取结论：须现取 \`security find-generic-password -s ${GITHUB_TOKEN_SERVICE} -w\`，禁止回显/落文件`,
    );
  }
  const docFiles = [
    path.join(root, 'docs', 'agents', 'security', '凭据与密钥.md'),
    path.join(root, 'docs', 'agents.custom', 'security', '凭据与密钥.md'),
    path.join(root, 'docs', 'agents.custom', 'private', 'security', '凭据与密钥.md'),
  ].filter((file) => fs.existsSync(file));
  if (docFiles.length === 0) return;
  const docs = docFiles.map((file) => readText(file));
  const doc = docs.find((text) => text.includes(GITHUB_TOKEN_SERVICE));
  if (!doc) return;
  if (!doc.includes('Administration: write')) {
    fail('凭据与密钥.md 未说明删库/改设置所需的 Administration: write 权限');
  }
}

const resolveThemes = (themeRoot) => {
  if (!fs.existsSync(themeRoot)) return {};
  const themes = {};
  for (const entry of fs.readdirSync(themeRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !RULE_THEME_NAMES.includes(entry.name)) continue;
    const files = readThemeFiles(path.join(themeRoot, entry.name));
    if (files.length > 0) themes[entry.name] = files;
  }
  return themes;
};

const readText = (file) => fs.readFileSync(file, 'utf8');

export const checkHeader = (file, fail) => {
  const text = readText(file);
  const frontmatter = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!frontmatter) {
    for (const key of headerKeys) {
      if (!text.includes(key)) fail(`${path.basename(file)} 缺少文件头字段「${key}」`);
    }
    return;
  }
  const name = path.basename(file);
  if (!/^name:\s*\S+/m.test(frontmatter[1])) fail(`${name} frontmatter 缺少 name`);
  if (!/^description:\s*\S+/m.test(frontmatter[1])) {
    fail(`${name} frontmatter 缺少 description`);
  }
};

const checkLegacyRefs = (file, label, fail) => {
  const lines = readText(file).split('\n');
  for (const [index, line] of lines.entries()) {
    if (/见第\s*\d+\s*节|见上文第\s*\d+\s*条/.test(line)) {
      fail(`${label}:${index + 1} 存在旧式章节引用`);
    }
  }
};

const checkSize = (file, label, maxBytes, warn) => {
  const size = fs.statSync(file).size;
  if (size > maxBytes) warn(`${label} 超过 ${maxBytes} 字节（当前 ${size} 字节）`);
};

const checkAgentsSize = (root, rules, config, fail) => {
  const size = agentsBodyBytes(root, rules, config);
  const limit = config.limit ?? DEFAULT_RULE_LIMIT;
  if (size > limit) {
    fail(`AGENTS.md 正文超过 ${limit} 字节（当前 ${size} 字节；rules.limit 可调整）`);
  }
};

const checkLinks = (root, file, label, fail) => {
  const re = /`(docs\/agents\/[^`]+\.md)`/g;
  for (const match of readText(file).matchAll(re)) {
    if (match[1].includes('<')) continue;
    if (!fs.existsSync(path.join(root, match[1]))) {
      fail(`${label} 引用不存在的文件：${match[1]}`);
    }
  }
};

const KIT_ALLOWED_PATHS = [
  /^packages\/(basic|form|feedback|layout|navigation|overlay|data)\/[^/]+$/,
  /^packages\/(commons|hooks|functions)\/[^/]+$/,
  /^docs\/agents\/(core|testing|frontend|workspace)$/,
  /^docs\/agents\.custom\/(core|testing|frontend|workspace)$/,
  /^docs\/agents\.custom\/private$/,
];

const checkKitPackageName = (kitDir, rel, fail) => {
  const abs = path.join(kitDir, rel);
  if (!fs.existsSync(abs)) {
    fail(`kit submodule 目录不存在：${rel}`);
    return;
  }
  if (!rel.startsWith('packages/')) return;
  const pkgFile = path.join(abs, 'package.json');
  if (!fs.existsSync(pkgFile)) {
    fail(`${rel} 缺少 package.json`);
    return;
  }
  let name;
  try {
    name = JSON.parse(readText(pkgFile)).name;
  } catch {
    fail(`${rel} package.json 无法解析`);
    return;
  }
  if (!name?.startsWith('@uilo/kit-')) fail(`${rel} 包名不是 @uilo/kit-*：${String(name)}`);
};

const checkKitModulePath = (kitDir, rel, seen, fail) => {
  if (seen.has(rel)) fail(`kit .gitmodules 重复条目：${rel}`);
  seen.add(rel);
  if (!KIT_ALLOWED_PATHS.some((re) => re.test(rel))) fail(`kit .gitmodules 非法路径：${rel}`);
  checkKitPackageName(kitDir, rel, fail);
};

const checkKitRegistered = (kitDir, seen, fail) => {
  const packagesDir = path.join(kitDir, 'packages');
  for (const group of fs.readdirSync(packagesDir)) {
    const groupDir = path.join(packagesDir, group);
    if (!fs.statSync(groupDir).isDirectory()) continue;
    for (const name of fs.readdirSync(groupDir)) {
      if (!fs.statSync(path.join(groupDir, name)).isDirectory()) continue;
      const rel = `packages/${group}/${name}`;
      if (!seen.has(rel)) fail(`kit 子库未登记 submodule：${rel}`);
    }
  }
};

const checkKitSubmodules = (root, fail, warn) => {
  const kitDir = path.join(root, 'packages', 'kit');
  const modulesFile = path.join(kitDir, '.gitmodules');
  if (!fs.existsSync(kitDir)) {
    warn('packages/kit 不存在，跳过前端 kit 子库校验');
    return;
  }
  if (!fs.existsSync(modulesFile)) {
    fail('packages/kit/.gitmodules 不存在');
    return;
  }
  const paths = [...readText(modulesFile).matchAll(/^\s*path\s*=\s*(.+)$/gm)].map((m) =>
    m[1].trim(),
  );
  const seen = new Set();
  for (const rel of paths) checkKitModulePath(kitDir, rel, seen, fail);
  checkKitRegistered(kitDir, seen, fail);
};

const checkTheme = (ctx, theme, files) => {
  const { themeRoot, fail, warn } = ctx;
  const dir = path.join(themeRoot, theme);
  if (files.length === 0) {
    fail(`${theme} 规则子仓未初始化`);
    return;
  }
  for (const file of files) {
    const target = path.join(dir, file);
    checkHeader(target, fail);
    checkLegacyRefs(target, `${theme}/${file}`, fail);
    checkSize(target, `${theme}/${file}`, 25 * 1024, warn);
  }
};

const checkAgentsFile = (ctx) => {
  const { root, files, rules, config, isRuleRoot, fail } = ctx;
  const existing = [];
  for (const file of files) {
    const target = path.join(root, file);
    if (!fs.existsSync(target)) {
      fail(`${file} 不存在`);
      continue;
    }
    existing.push(target);
    checkLinks(root, target, file, fail);
    checkLegacyRefs(target, file, fail);
  }
  if (!config.error && existing.length > 0) {
    try {
      checkAgentsSize(root, rules, config, fail);
    } catch (error) {
      fail(error.message);
    }
  }
  if (
    existing.length > 0 &&
    (isRuleRoot || existing.some((file) => readText(file).includes(GITHUB_TOKEN_SERVICE)))
  ) {
    checkGithubTokenRule(root, fail, existing[0]);
  }
};

const collectMarkdownFiles = (dir, seen = new Set()) => {
  if (!fs.existsSync(dir)) return [];
  let real;
  try {
    real = fs.realpathSync(dir);
  } catch {
    return [];
  }
  if (seen.has(real)) return [];
  seen.add(real);
  const files = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'README.md' || entry.name === 'AGENTS.md') continue;
    const abs = path.join(dir, entry.name);
    let stat;
    try {
      stat = fs.statSync(abs);
    } catch {
      continue;
    }
    if (stat.isDirectory()) {
      files.push(...collectMarkdownFiles(abs, seen));
    } else if (stat.isFile() && entry.name.endsWith('.md')) {
      files.push(abs);
    }
  }
  return files;
};

const checkCustomDocs = (ctx) => {
  const { root, fail, warn } = ctx;
  const customRoot = path.join(root, 'docs', 'agents.custom');
  for (const file of collectMarkdownFiles(customRoot)) {
    const label = path.relative(root, file).split(path.sep).join('/');
    checkHeader(file, fail);
    checkLegacyRefs(file, label, fail);
    checkSize(file, label, 25 * 1024, warn);
  }
};

const checkThemes = (ctx) => {
  const { root, themeRoot, fail, warn } = ctx;
  for (const [theme, files] of Object.entries(resolveThemes(themeRoot))) {
    checkTheme({ themeRoot, fail, warn }, theme, files);
  }
  checkCustomDocs({ root, fail, warn });
  checkPlaintextTokens(root, fail);
};

export const checkProjectRules = (root, fail) => {
  const dir = path.join(root, 'docs', 'agents.project');
  if (!fs.existsSync(dir)) return;
  const files = fs.readdirSync(dir).filter((name) => name.endsWith('.md') && name !== 'README.md');
  for (const file of files) {
    checkHeader(path.join(dir, file), fail);
  }
};

export function runRulesCheck(options = {}) {
  const root = path.resolve(options.root ?? process.cwd());
  const failures = [];
  const warnings = [];
  const fail = (msg) => failures.push(msg);
  const warn = (msg) => warnings.push(msg);

  const rulesDir = path.join(root, 'docs', 'agents');
  const agentsDir = path.join(root, 'docs', 'agents');
  const isRulesSource = isRulesRepo(root);
  const isRuleRoot = fs.existsSync(rulesDir);
  const themeRoot = isRulesSource ? root : isRuleRoot ? rulesDir : agentsDir;
  const config = readRulesConfig(root);
  if (config.error) fail(config.error);
  const scan = config.error
    ? { entries: [], errors: [] }
    : collectRuleSources(root, config, { useCache: false });
  for (const message of scan.errors) fail(message);
  const rules = scan.entries;

  checkAgentsFile({
    root,
    files: ruleOutputFiles(config),
    rules,
    config,
    isRuleRoot,
    fail,
    warn,
  });
  if (isRuleRoot) checkKitSubmodules(root, fail, warn);
  checkThemes({ root, themeRoot, fail, warn });
  checkProjectRules(root, fail);

  return { failures, warnings };
}

const isMain =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const { i18n } = createRulesCli(process.argv.slice(2));
  const t = (key, params) => i18n.format(key, params);
  const { failures, warnings } = runRulesCheck({ root: process.cwd() });
  for (const message of warnings) console.log(t('cli.rules.warn', { message }));
  for (const message of failures) console.log(t('cli.rules.fail', { message }));

  console.log(
    `\n${t('cli.rules.summary', { title: t('cli.rules.result'), status: failures.length === 0 ? t('cli.rules.passed') : t('cli.rules.failed'), failures: failures.length, warnings: warnings.length })}`,
  );
  if (failures.length > 0) process.exit(1);
}
