import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');

const run = (cwd, args = []) =>
  spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
const tempRoot = () => mkdtemp(join(tmpdir(), 'uilo-agents-md-'));

const writeRule = async (root) => {
  const rule = (name, description) =>
    `---\nname: ${name}\ndescription: ${description}\n---\n\n# 规则\n`;
  await writeFile(
    join(root, 'docs', 'agents', 'core', 'architecture.md'),
    rule('engineering-architecture', '改架构时读取。'),
  );
  await writeFile(
    join(root, 'docs', 'agents', 'core', 'function-split.md'),
    rule('engineering-function-split', '拆分函数时读取。'),
  );
};

test('缺少 AGENTS.md 时 check 失败', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));

  const result = run(root, ['check']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /AGENTS\.md 不存在/);
});

test('引用与规则目录齐全时通过', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'docs', 'agents', 'core'), { recursive: true });
  await writeFile(join(root, 'docs', 'agents', 'AGENTS.md'), '# 规则\n');
  await writeRule(root);
  const built = run(root, ['build']);
  assert.equal(built.status, 0, built.stderr);

  const result = run(root, ['check']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /Rules check passed/);
  const zh = run(root, ['check', '--lang', 'zh-CN']);
  assert.equal(zh.status, 0, zh.stderr);
  assert.match(zh.stdout, /规则校验：通过/);
});
