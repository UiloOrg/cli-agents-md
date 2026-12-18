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
const tempRoot = () => mkdtemp(join(tmpdir(), 'uilo-rules-'));

test('缺少 AGENTS.md 时失败', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));

  const result = run(root);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /AGENTS\.md 不存在/);
});

test('引用与规则目录齐全时通过', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'docs', 'agents', 'core'), { recursive: true });
  await writeFile(join(root, 'docs', 'agents', 'AGENTS.md'), '# 规则\n');
  await writeFile(join(root, 'docs', 'agents', 'core', '架构与仓库.md'), '# 规则\n');
  await writeFile(join(root, 'AGENTS.md'), '见 `docs/agents/core/架构与仓库.md`。\n');

  const result = run(root);
  assert.equal(result.status, 0);
  assert.match(result.stdout, /Rules check passed/);
  const zh = run(root, ['--lang', 'zh-CN']);
  assert.match(zh.stdout, /规则校验：通过/);
});
