import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');

const MINIMAL = `# 必读

必须先完整阅读 [BOOTSTRAP.md](./BOOTSTRAP.md)，按其中流程完成子仓库同步与规则构建后再开始工作。

> 本文件是受版本控制的初始化引导。运行 \`uilo-agents-md build\` 后会被完整规则覆盖；生成结果不提交，禁止手改。
`;

const RULE = `---
name: core-demo
description: 修改演示规则时使用。
---

# 演示规则

正文。
`;

const write = (root, rel, content) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const isolatedGitEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));

const makeRepo = (t, rules = {}) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-bootstrap-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  write(root, 'AGENTS.md', MINIMAL);
  write(root, 'docs/agents/core/演示.md', RULE);
  if (Object.keys(rules).length > 0) {
    write(root, 'uilo.config.json', JSON.stringify({ rules: { always: [], ...rules } }));
  }
  const env = isolatedGitEnv();
  execFileSync('git', ['init', '-q'], { cwd: root, env });
  execFileSync('git', ['config', 'user.name', 'Test'], { cwd: root, env });
  execFileSync('git', ['config', 'user.email', 'test@example.invalid'], { cwd: root, env });
  execFileSync('git', ['add', '-A'], { cwd: root, env });
  execFileSync('git', ['commit', '-qm', 'init'], { cwd: root, env });
  return root;
};

const run = (root, args) =>
  spawnSync(process.execPath, [cli, ...args, '--root', root], {
    encoding: 'utf8',
    env: isolatedGitEnv(),
  });

const worktreeState = (root, file = 'AGENTS.md') =>
  execFileSync('git', ['ls-files', '-v', '--', file], {
    cwd: root,
    encoding: 'utf8',
    env: isolatedGitEnv(),
  }).trim();

const statusFor = (root, file = 'AGENTS.md') =>
  execFileSync('git', ['status', '--porcelain', '--', file], {
    cwd: root,
    encoding: 'utf8',
    env: isolatedGitEnv(),
  }).trim();

test('最小引导构建设置 skip-worktree，状态记录在 Git index，后续不再设置', (t) => {
  const root = makeRepo(t);
  assert.match(worktreeState(root), /^H /);

  const built = run(root, ['build', '--json']);
  assert.equal(built.status, 0, built.stderr);
  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /生成物：/);
  assert.match(worktreeState(root), /^S /);
  assert.equal(statusFor(root), '');

  const again = run(root, ['build', '--json']);
  assert.equal(again.status, 0, again.stderr);
  assert.deepEqual(JSON.parse(again.stdout).fixes, []);
  assert.match(worktreeState(root), /^S /);
  assert.equal(statusFor(root), '');
});

test('minimalBootstrap: false 不设置且清除已有 skip-worktree，生成内容可见', (t) => {
  const root = makeRepo(t, { minimalBootstrap: false });
  const built = run(root, ['build', '--json']);
  assert.equal(built.status, 0, built.stderr);
  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /生成物：/);
  assert.doesNotMatch(worktreeState(root), /^S /);
  assert.match(statusFor(root), /^M\s+AGENTS\.md$|^ M AGENTS\.md$/);

  const enabledRoot = makeRepo(t);
  assert.equal(run(enabledRoot, ['build', '--json']).status, 0);
  assert.match(worktreeState(enabledRoot), /^S /);
  write(
    enabledRoot,
    'uilo.config.json',
    JSON.stringify({ rules: { always: [], minimalBootstrap: false } }),
  );
  const disabled = run(enabledRoot, ['build', '--json']);
  assert.equal(disabled.status, 0, disabled.stderr);
  assert.doesNotMatch(worktreeState(enabledRoot), /^S /);
  assert.notEqual(statusFor(enabledRoot), '');
});

test('check 与 build --dry-run 不修改 skip-worktree 状态', (t) => {
  const root = makeRepo(t);
  const checked = run(root, ['check', '--only', 'agents,bootstrap', '--json']);
  assert.equal(checked.status, 0, checked.stdout);
  assert.match(worktreeState(root), /^H /);

  const dry = run(root, ['build', '--dry-run', '--json']);
  assert.equal(dry.status, 1);
  assert.match(worktreeState(root), /^H /);
  assert.equal(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), MINIMAL);
});

test('bootstrap 检查阻止提交生成的 AGENTS.md，配置关闭后同步放行', (t) => {
  const root = makeRepo(t);
  write(root, 'AGENTS.md', '# 生成物：由 `uilo-agents-md build` 生成\n');
  execFileSync('git', ['add', 'AGENTS.md'], { cwd: root, env: isolatedGitEnv() });
  const rejected = run(root, ['check', '--only', 'bootstrap', '--json']);
  assert.equal(rejected.status, 1);
  assert.equal(JSON.parse(rejected.stdout).diagnostics[0].code, 'bootstrap/staged');

  write(
    root,
    'uilo.config.json',
    JSON.stringify({ rules: { always: [], minimalBootstrap: false } }),
  );
  const allowed = run(root, ['check', '--only', 'bootstrap', '--json']);
  assert.equal(allowed.status, 0, allowed.stdout);
});

test('非 Git 仓库构建不因 skip-worktree 逻辑失败', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-bootstrap-nogit-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  write(root, 'AGENTS.md', MINIMAL);
  write(root, 'docs/agents/core/演示.md', RULE);
  const built = run(root, ['build', '--json']);
  assert.equal(built.status, 0, built.stderr);
  assert.match(fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8'), /生成物：/);
});
