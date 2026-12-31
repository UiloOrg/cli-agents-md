import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { discoverRuleRoots, runAgents } from '../src/agents.mjs';
import { checkRuleMountRegistrations, checkWorkspaceRuleCoverage } from '../src/rules-check.mjs';

const makeTempFixture = (t, prefix) => {
  const root = fs.mkdtempSync(path.join(tmpdir(), prefix));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (rel, content) => {
    const file = path.join(root, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, content);
  };
  return { root, write };
};

test('discoverRuleRoots 不跳过名为 press 的规则包', (t) => {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'uilo-agents-md-roots-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsPackage = path.join(root, 'packages', 'cli', 'packages', 'press');
  fs.mkdirSync(path.join(docsPackage, 'docs', 'agents'), { recursive: true });
  fs.mkdirSync(path.join(docsPackage, '.git'), { recursive: true });
  fs.writeFileSync(path.join(docsPackage, 'package.json'), '{}');
  const nodeDocs = path.join(root, 'packages', 'cli', 'docs', 'agents');
  fs.mkdirSync(nodeDocs, { recursive: true });

  assert.deepEqual(discoverRuleRoots(root), ['packages/cli/packages/press']);
});

test('规则挂载要求公共主题对应定制与私有注册且定制设置 update = none', (t) => {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'uilo-agents-md-mounts-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const writeMounts = (content) => fs.writeFileSync(path.join(root, '.gitmodules'), content);
  writeMounts(
    '[submodule "docs/agents/core"]\n\tpath = docs/agents/core\n\turl = https://example.com/core.git\n',
  );
  let errors = checkRuleMountRegistrations(root, 'packages/demo');
  assert.ok(errors.some((item) => item.includes('缺少对应定制规则注册 docs/agents.custom/core')));
  assert.ok(errors.some((item) => item.includes('缺少私有规则注册 docs/agents.custom/private')));

  writeMounts(
    [
      '[submodule "docs/agents/core"]',
      '\tpath = docs/agents/core',
      '\turl = https://example.com/core.git',
      '[submodule "docs/agents.custom/core"]',
      '\tpath = docs/agents.custom/core',
      '\turl = https://example.com/core-custom.git',
      '[submodule "docs/agents.custom/private"]',
      '\tpath = docs/agents.custom/private',
      '\turl = https://example.com/private.git',
      '\tupdate = none',
      '',
    ].join('\n'),
  );
  errors = checkRuleMountRegistrations(root, 'packages/demo');
  assert.ok(errors.some((item) => item.includes('docs/agents.custom/core 必须设置 update = none')));
  writeMounts(
    [
      '[submodule "docs/agents/core"]',
      '\tpath = docs/agents/core',
      '\turl = https://example.com/core.git',
      '[submodule "docs/agents.custom/core"]',
      '\tpath = docs/agents.custom/core',
      '\turl = https://example.com/core-custom.git',
      '\tupdate = none',
      '[submodule "docs/agents.custom/private"]',
      '\tpath = docs/agents.custom/private',
      '\turl = https://example.com/private.git',
      '\tupdate = none',
      '',
    ].join('\n'),
  );
  assert.deepEqual(checkRuleMountRegistrations(root, 'packages/demo'), []);
});

test('母仓必须覆盖子仓依赖的公共与定制规则主题', (t) => {
  const { root, write } = makeTempFixture(t, 'uilo-agents-md-coverage-');
  write('docs/agents/core/a.md', '# a\n');
  write('docs/agents.custom/core/a.md', '# a\n');
  write('docs/agents.custom/private/a.md', '# a\n');
  const child = path.join(root, 'packages/demo');
  write(
    'packages/demo/.gitmodules',
    [
      '[submodule "docs/agents/core"]',
      '\tpath = docs/agents/core',
      '\turl = https://example.com/core.git',
      '[submodule "docs/agents/frontend"]',
      '\tpath = docs/agents/frontend',
      '\turl = https://example.com/frontend.git',
      '[submodule "docs/agents.custom/core"]',
      '\tpath = docs/agents.custom/core',
      '\turl = https://example.com/core-custom.git',
      '\tupdate = none',
      '[submodule "docs/agents.custom/frontend"]',
      '\tpath = docs/agents.custom/frontend',
      '\turl = https://example.com/frontend-custom.git',
      '\tupdate = none',
      '[submodule "docs/agents.custom/private"]',
      '\tpath = docs/agents.custom/private',
      '\turl = https://example.com/private.git',
      '\tupdate = none',
      '',
    ].join('\n'),
  );
  let errors = checkWorkspaceRuleCoverage(root, [root, child]);
  assert.ok(errors.some((item) => item.includes('公共规则主题：frontend')));
  assert.ok(errors.some((item) => item.includes('定制规则主题：frontend')));
  write('docs/agents/frontend/a.md', '# a\n');
  write('docs/agents.custom/frontend/a.md', '# a\n');
  errors = checkWorkspaceRuleCoverage(root, [root, child]);
  assert.deepEqual(errors, []);
});

test('只有 inline 规则的根仓可以正常构建', (t) => {
  const { root, write } = makeTempFixture(t, 'uilo-agents-md-inline-only-');
  write(
    'uilo.config.json',
    JSON.stringify({
      rules: {
        outputs: ['AGENTS.md'],
        sources: [
          {
            name: '公共规则',
            glob: 'docs/agents/**/*.md',
            inline: ['core/task-execution'],
            optional: true,
          },
        ],
      },
    }),
  );
  write(
    'docs/agents/core/task-execution.md',
    '---\nname: core-task-execution\ndescription: 任务执行测试。\n---\n\n# 任务执行\n\n持续执行。\n',
  );
  const result = runAgents({ root, mode: 'build', validate: false });
  assert.deepEqual(result.failures, []);
  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /持续执行/);
});

test('workspace 跳过未初始化规则工作树的子仓', (t) => {
  const { root, write } = makeTempFixture(t, 'uilo-agents-md-empty-child-');
  write(
    'AGENTS.md',
    '# 必读\n\n必须先完整阅读 [BOOTSTRAP.md](./BOOTSTRAP.md)，按其中流程完成子仓库同步与规则构建后再开始工作。\n\n> 本文件是受版本控制的初始化引导。运行 `uilo-agents-md build` 后会被完整规则覆盖；生成结果不提交，禁止手改。\n',
  );
  write('docs/agents/core/a.md', '---\nname: core-a\ndescription: 测试规则时使用。\n---\n\n# A\n');
  write('packages/demo/.git/HEAD', 'ref: refs/heads/main\n');
  write(
    'packages/demo/package.json',
    JSON.stringify({
      name: '@demo/pkg',
      devDependencies: { '@uilo/config': '^1.0.0' },
      scripts: { 'test:rules': 'uilo-agents-md check' },
    }),
  );
  fs.mkdirSync(path.join(root, 'packages/demo/docs/agents/core'), { recursive: true });
  const result = runAgents({ root, mode: 'check', workspace: true, validate: false });
  assert.deepEqual(result.failures, []);
});
