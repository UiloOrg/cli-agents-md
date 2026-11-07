#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : '';
};

const root = path.resolve(option('--root') || process.cwd());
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
  for (const required of ['AGENTS.md', 'src/i18n/en-US.json', 'tests']) {
    if (!fs.existsSync(path.join(dir, required))) {
      failures.push(`${label} 缺少 ${required}`);
    }
  }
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

if (failures.length) {
  for (const failure of failures) console.error(`- ${failure}`);
  console.error(`\n规则校验：失败 ${failures.length} 项`);
  process.exit(1);
}
console.log('规则校验：通过');
