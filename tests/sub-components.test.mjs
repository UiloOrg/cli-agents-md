import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkSubComponents } from '../src/sub-components.mjs';

async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'uilo-sub-components-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const write = async (file, content) => {
  await mkdir(join(file, '..'), { recursive: true });
  await writeFile(file, content);
};

const writeKitComponent = async (root, options) => {
  const { category, dir, name, template, source = '' } = options;
  const base = join(root, 'packages/kit/packages', category, dir);
  await write(
    join(base, 'package.json'),
    JSON.stringify({ name: `@uilo/kit-${dir}`, version: '0.0.0', uilo: { name } }),
  );
  await write(
    join(base, 'src', `${name}.vue`),
    `<script lang="ts">${source}</script>\n<template>${template}</template>`,
  );
  return base;
};

const writeSpec = async (root, rows) => {
  await write(
    join(root, 'docs/agents/frontend/subcomponent-passthrough.md'),
    `| 外层组件 | 直接内部组件 | 状态 |\n| --- | --- | --- |\n${rows.join('\n')}\n`,
  );
};

const OUTER_SOURCE = `
export interface SubComponents { inner?: { props?: Record<string, unknown> } }
export interface Props { subComponents?: SubComponents }
`;
const OUTER_SETUP = `
import { UInner } from '@uilo/kit-inner';
const props = withDefaults(defineProps<Props>(), { subComponents: () => ({}) });
const merged = mergeSubProps(props.subComponents?.inner?.props ?? {}, {});
defineExpose({ subComponents: { inner: null } });
`;

async function writeInner(root) {
  await writeKitComponent(root, {
    category: 'basic',
    dir: 'inner',
    name: 'UInner',
    template: '<div />',
  });
}

async function writeOuter(
  root,
  { template = '<UInner v-bind="merged" />', source = OUTER_SOURCE + OUTER_SETUP } = {},
) {
  const base = await writeKitComponent(root, {
    category: 'basic',
    dir: 'outer',
    name: 'UOuter',
    template,
    source,
  });
  await write(join(base, 'tests/outer.test.ts'), `subComponents inner`);
  await write(
    join(base, 'README.zh-CN.md'),
    '| `subComponents?` | `SubComponents` | — | 内部组件配置。 |\n\n### 实例方法\n\n| `inner?` | — | 内部组件。 |\n',
  );
}

function run(root, exemptions = new Map()) {
  const failures = [];
  checkSubComponents({
    root,
    requireSpec: true,
    report: (message) => failures.push(message),
    exemptions,
  });
  return failures;
}

test('实现完整时通过', async () => {
  await withTemp(async (root) => {
    await writeInner(root);
    await writeOuter(root);
    await writeSpec(root, ['| `UOuter` | `UInner` | 已实现 |']);
    assert.deepEqual(run(root), []);
  });
});

test('合并公开与定制规范适用范围表', async () => {
  await withTemp(async (root) => {
    await writeInner(root);
    await writeOuter(root);
    await write(
      join(root, 'docs/agents.custom/frontend/subcomponent-passthrough.md'),
      '| 外层组件 | 直接内部组件 | 状态 |\n| --- | --- | --- |\n| `UOuter` | `UInner` | 已实现 |\n',
    );
    assert.deepEqual(run(root), []);
  });
});

test('缺少 subComponents 实现时报错', async () => {
  await withTemp(async (root) => {
    await writeInner(root);
    await writeOuter(root, { source: "import { UInner } from '@uilo/kit-inner';" });
    await writeSpec(root, ['| `UOuter` | `UInner` | 已实现 |']);
    const failures = run(root);
    assert.ok(
      failures.some((message) => message.includes('UOuter') && message.includes('subComponents')),
    );
  });
});

test('规范清单缺少组件时报错', async () => {
  await withTemp(async (root) => {
    await writeInner(root);
    await writeOuter(root);
    await writeSpec(root, []);
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('规范适用范围表缺少 UOuter')));
  });
});

test('豁免项不要求 subComponents', async () => {
  await withTemp(async (root) => {
    await writeKitComponent(root, {
      category: 'basic',
      dir: 'icon',
      name: 'UIcon',
      template: '<span />',
    });
    await writeKitComponent(root, {
      category: 'form',
      dir: 'input',
      name: 'UInput',
      template: '<UIcon />',
      source: "import { UIcon } from '@uilo/kit-icon';",
    });
    await writeSpec(root, ['| `UInput` | `UIcon` | 不适用：多实例装饰图标 |']);
    const exemptions = new Map([['UInput|UIcon', '多实例装饰图标']]);
    assert.deepEqual(run(root, exemptions), []);
  });
});

test('脚本中的类型名不当作内部组件', async () => {
  await withTemp(async (root) => {
    await writeKitComponent(root, {
      category: 'basic',
      dir: 'outer',
      name: 'UOuter',
      template: '<div />',
      source: 'export interface UOuterProps {}',
    });
    await writeSpec(root, []);
    assert.deepEqual(run(root), []);
  });
});

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');
const runCli = (args, cwd) =>
  spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });

test('组件独立目录可直接运行 check --only sub-components --root', async () => {
  await withTemp(async (root) => {
    await writeInner(root);
    await writeOuter(root);
    const component = join(root, 'packages/kit/packages/basic/outer');
    const result = runCli(['check', '--only', 'sub-components', '--root', component], root);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /Composite component check passed/);
  });
});

test('组件独立目录缺实现时 CLI 失败', async () => {
  await withTemp(async (root) => {
    await writeInner(root);
    await writeOuter(root, { source: "import { UInner } from '@uilo/kit-inner';" });
    const component = join(root, 'packages/kit/packages/basic/outer');
    const result = runCli(['check', '--only', 'sub-components', '--root', component], root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /subComponents/);
  });
});

test('组件根目录执行 uilo-agents-md check 自动检查 subComponents', async () => {
  await withTemp(async (root) => {
    await write(
      join(root, 'package.json'),
      JSON.stringify({ name: '@uilo/kit-outer', version: '0.0.0', uilo: { name: 'UOuter' } }),
    );
    await write(
      join(root, 'src/UOuter.vue'),
      '<script lang="ts">import { UInner } from \'@uilo/kit-inner\';</script>\n<template><UInner /></template>',
    );
    await write(join(root, 'src/i18n/en-US.json'), '{}');
    await write(join(root, 'AGENTS.md'), '# 规则\n');
    await mkdir(join(root, 'tests'), { recursive: true });

    const result = runCli(['check'], root);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /subComponents/);
  });
});
