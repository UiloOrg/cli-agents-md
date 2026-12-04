#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : '';
};

const command = args[0] && !args[0].startsWith('--') ? args[0] : 'check';
const root = path.resolve(option('--root') || process.cwd());
const componentOption = option('--component');
const componentMode = Boolean(componentOption);
const componentRoot = path.resolve(componentOption || root);
const hasUiloComponent = (dir) => {
  try {
    return Boolean(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).uilo?.name);
  } catch {
    return false;
  }
};

if (['index', 'validate'].includes(command)) {
  const { runRulesCommand } = await import('./index.mjs');
  process.exit(runRulesCommand(command, args, root));
}

if (command === 'agents') {
  const { runAgents } = await import('./agents.mjs');
  const flags = new Set(args);
  const mode = flags.has('--write') ? 'write' : 'check';
  const result = runAgents({
    root,
    mode,
    dryRun: flags.has('--dry-run'),
    strict: flags.has('--strict'),
    lenient: flags.has('--lenient') || mode === 'write',
  });
  if (flags.has('--dry-run')) {
    for (const action of result.actions) console.log(`[dry-run] ${action}`);
  }
  for (const warning of result.warnings) console.log(`警告：${warning}`);
  for (const failure of result.failures) console.error(`失败：${failure}`);
  const label = mode === 'check' ? '子库规则索引校验' : '子库规则索引同步';
  console.log(
    `\n${label}：${result.failures.length === 0 ? '通过' : '失败'}；失败 ${result.failures.length} 项，警告 ${result.warnings.length} 项。`,
  );
  process.exit(result.failures.length === 0 ? 0 : 1);
}

if (command === 'check-rules') {
  const { runRulesCheck } = await import('./rules-check.mjs');
  const { failures, warnings } = runRulesCheck({ root });
  for (const message of warnings) console.log(`警告：${message}`);
  for (const message of failures) console.error(`失败：${message}`);
  console.log(
    `\n规则文件检查：${failures.length === 0 ? '通过' : '失败'}；失败 ${failures.length} 项，警告 ${warnings.length} 项。`,
  );
  process.exit(failures.length === 0 ? 0 : 1);
}

if (command === 'check-i18n') {
  const { checkI18n } = await import('./i18n.mjs');
  const failures = [];
  const isComponent = componentMode || hasUiloComponent(componentRoot);
  const count = checkI18n({
    root: isComponent ? componentRoot : root,
    component: isComponent,
    report: (message) => failures.push(message),
  });
  if (failures.length) {
    for (const failure of failures) console.error(`- ${failure}`);
    console.error(`\n国际化检查：失败 ${failures.length} 项`);
    process.exit(1);
  }
  console.log(`国际化检查：通过（${count} 个组件）`);
  process.exit(0);
}

if (command === 'check-sub-components') {
  const { checkSubComponents } = await import('./sub-components.mjs');
  const failures = [];
  const isComponent = componentMode || hasUiloComponent(componentRoot);
  const count = checkSubComponents({
    root: isComponent ? componentRoot : root,
    component: isComponent,
    requireSpec: !isComponent,
    report: (message) => failures.push(message),
  });
  if (failures.length) {
    for (const failure of failures) console.error(`- ${failure}`);
    console.error(`\n复合组件检查：失败 ${failures.length} 项`);
    process.exit(1);
  }
  console.log(`复合组件检查：通过（${count} 个内部组件）`);
  process.exit(0);
}

const categories = (option('--components') || '')
  .split(',')
  .map((item) => item.trim())
  .filter(Boolean);
const failures = [];

const agents = path.join(root, 'AGENTS.md');
if (!fs.existsSync(agents)) {
  failures.push('AGENTS.md 不存在');
} else {
  const text = fs.readFileSync(agents, 'utf8');
  for (const match of text.matchAll(/`(docs\/agents\/[^`\s]+?\.md)`/g)) {
    if (match[1].includes('<')) continue;
    if (!fs.existsSync(path.join(root, match[1]))) {
      failures.push(`AGENTS.md 引用不存在：${match[1]}`);
    }
  }
}

if (!fs.existsSync(path.join(root, 'docs/agents/AGENTS.md'))) {
  failures.push('docs/agents/AGENTS.md 不存在（规则 submodule 未初始化？）');
}

const checkComponent = (dir, label) => {
  for (const required of ['AGENTS.md', 'tests']) {
    if (!fs.existsSync(path.join(dir, required))) {
      failures.push(`${label} 缺少 ${required}`);
    }
  }
  if (!fs.existsSync(path.join(dir, 'src/i18n/en-US.json'))) return;
  const examplesDir = path.join(dir, 'examples');
  if (!fs.existsSync(examplesDir)) return;
  for (const file of fs.readdirSync(examplesDir)) {
    if (!file.endsWith('.vue') || file.endsWith('.en-US.vue')) continue;
    const text = fs.readFileSync(path.join(examplesDir, file), 'utf8');
    if (!/[\u4e00-\u9fff]/.test(text)) continue;
    const english = file.replace(/\.vue$/, '.en-US.vue');
    if (!fs.existsSync(path.join(examplesDir, english))) {
      failures.push(`${label}/examples/${file} 含中文文案但缺少 ${english}`);
    }
  }
};

for (const category of categories) {
  const categoryDir = path.join(root, 'packages', category);
  if (!fs.existsSync(categoryDir)) continue;
  for (const entry of fs.readdirSync(categoryDir, { withFileTypes: true })) {
    if (entry.isDirectory())
      checkComponent(path.join(categoryDir, entry.name), `${category}/${entry.name}`);
  }
}

if (hasUiloComponent(root)) {
  const { checkSubComponents } = await import('./sub-components.mjs');
  checkSubComponents({
    root,
    component: true,
    requireSpec: false,
    report: (message) => failures.push(message),
  });
  const { checkI18n } = await import('./i18n.mjs');
  checkI18n({
    root,
    component: true,
    report: (message) => failures.push(message),
  });
}

if (failures.length) {
  for (const failure of failures) console.error(`- ${failure}`);
  console.error(`\n规则校验：失败 ${failures.length} 项`);
  process.exit(1);
}
console.log('规则校验：通过');
