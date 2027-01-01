import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { runAgents } from '../src/agents.mjs';

const RULE = `---
name: core-demo
description: "在改演示规则时使用。"
metadata:
  id: "core/演示"
  title: "演示"
  category: core
  tags: "core"
  scope: public
  read: required
  applies: "**"
  verify: "pnpm test"
  updated: 2026-11-27
---

# 演示
`;

const makeRepo = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-agents-'));
  const repo = path.join(root, 'packages', 'kit', 'packages', 'demo');
  fs.mkdirSync(path.join(repo, '.git'), { recursive: true });
  fs.mkdirSync(path.join(repo, 'docs', 'agents', 'core'), { recursive: true });
  fs.writeFileSync(path.join(repo, 'docs', 'agents', 'core', '演示.md'), RULE);
  fs.writeFileSync(
    path.join(repo, 'docs', 'agents', 'core', '其他.md'),
    RULE.replace('core-demo', 'core-other').replace(/演示/g, '其他'),
  );
  fs.writeFileSync(path.join(repo, 'AGENTS.project.md'), '# 演示\n');
  fs.writeFileSync(
    path.join(repo, '.gitmodules'),
    [
      '[submodule "docs/agents/core"]',
      '\tpath = docs/agents/core',
      '\turl = git@github.com:UiloOrg/agent-rules-core.git',
      '[submodule "docs/agents.custom/core"]',
      '\tpath = docs/agents.custom/core',
      '\turl = git@github.com:UiloOrg/agent-rules-core-custom.git',
      '\tupdate = none',
      '[submodule "docs/agents.custom/private"]',
      '\tpath = docs/agents.custom/private',
      '\turl = git@github.com:UiloOrg/agent-rules-private.git',
      '\tupdate = none',
      '',
    ].join('\n'),
  );
  fs.mkdirSync(path.join(root, 'docs', 'agents', 'core'), { recursive: true });
  fs.writeFileSync(path.join(root, 'docs', 'agents', 'core', '演示.md'), RULE);
  fs.mkdirSync(path.join(root, 'docs', 'agents.custom', 'core'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'docs', 'agents.custom', 'core', '演示.md'),
    RULE.replace('core-demo', 'core-demo-custom').replace(
      'description: "在改演示规则时使用。"',
      'description: "项目差异：在改演示规则时使用。"',
    ),
  );
  fs.mkdirSync(path.join(root, 'docs', 'agents.custom', 'private', 'core'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'docs', 'agents.custom', 'private', 'core', '私有.md'),
    RULE.replace('core-demo', 'core-private').replace(/演示/g, '私有'),
  );
  fs.writeFileSync(
    path.join(root, '.gitmodules'),
    [
      '[submodule "docs/agents"]',
      '\tpath = docs/agents',
      '\turl = https://github.com/UiloOrg/agent-rules-zh.git',
      '[submodule "docs/agents.custom"]',
      '\tpath = docs/agents.custom',
      '\turl = https://github.com/UiloOrg/agent-rules-custom.git',
      '\tupdate = none',
      '',
    ].join('\n'),
  );
  fs.writeFileSync(path.join(repo, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
  fs.writeFileSync(
    path.join(repo, 'uilo.config.json'),
    JSON.stringify({ rules: { always: ['core/演示'] } }),
  );
  fs.writeFileSync(
    path.join(repo, 'package.json'),
    JSON.stringify({
      name: '@uilo/demo',
      version: '0.1.0',
      scripts: { 'test:rules': 'uilo-agents-md check --only agents' },
      devDependencies: { '@uilo/config': '^0.1.0', '@uilo/cli-agents-md': '^0.1.0' },
    }),
  );
  return { root, repo };
};

test('子库写入 Skill 式索引并可校验', () => {
  const { root, repo } = makeRepo();
  try {
    const write = runAgents({ root });
    assert.deepEqual(write.failures, []);
    assert.equal(write.actions.length, 2);

    const agents = fs.readFileSync(path.join(repo, 'AGENTS.md'), 'utf8');
    assert.match(agents, /^> 生成物：/);
    assert.doesNotMatch(agents, /RULES-INDEX/);
    assert.match(agents, /# 必读门禁（强制，先于一切操作）/);
    assert.match(agents, /违反视为任务未完成/);
    assert.match(agents, /docs\/agents\/core\/演示\.md` — 启动必读全文。/);
    assert.ok(agents.indexOf('# 必读门禁') < agents.indexOf('## 按需索引'));
    assert.ok(agents.includes(fs.realpathSync(repo)));

    const check = runAgents({ root, mode: 'check' });
    assert.deepEqual(check.failures, []);
    assert.deepEqual(runAgents({ root }).actions, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('规则变更后子库索引校验失败', () => {
  const { root, repo } = makeRepo();
  try {
    fs.writeFileSync(
      path.join(repo, 'uilo.config.json'),
      JSON.stringify({ rules: { always: [] } }),
    );
    runAgents({ root });
    const file = path.join(repo, 'docs', 'agents', 'core', '演示.md');
    fs.writeFileSync(
      file,
      fs.readFileSync(file, 'utf8').replace('在改演示规则时使用。', '说明已变更。'),
    );
    const check = runAgents({ root, mode: 'check' });
    assert.equal(check.failures.length, 1);
    assert.match(check.failures[0], /产物与规则源不一致/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('子库缺少 AGENTS.md Builder CLI 依赖时失败', () => {
  const { root, repo } = makeRepo();
  try {
    const pkgFile = path.join(repo, 'package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgFile, 'utf8'));
    delete pkg.devDependencies;
    fs.writeFileSync(pkgFile, JSON.stringify(pkg));
    const result = runAgents({ root });
    assert.ok(result.failures.some((item) => item.includes('@uilo/config')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('子库 AGENTS.project.md 含通用模板内容时失败', () => {
  const { root, repo } = makeRepo();
  try {
    fs.writeFileSync(
      path.join(repo, 'AGENTS.project.md'),
      '# 演示\n\n- 文档：`pnpm docs:gen`。全量门禁：`pnpm ci`。\n',
    );
    const result = runAgents({ root, mode: 'check' });
    assert.ok(result.failures.some((item) => item.includes('通用模板内容')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('子库缺少 AGENTS.project.md 只告警不失败', () => {
  const { root, repo } = makeRepo();
  try {
    fs.rmSync(path.join(repo, 'AGENTS.project.md'));
    const result = runAgents({ root });
    assert.deepEqual(result.failures, []);
    assert.ok(result.warnings.some((item) => item.includes('缺少 AGENTS.project.md')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
