import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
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

test('干净 clone 没有 ignored 辅助索引时只读 check 仍通过且不写文件', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'docs', 'agents', 'core'), { recursive: true });
  await mkdir(join(root, 'docs', 'reference'), { recursive: true });
  await writeRule(root);
  await writeFile(
    join(root, 'docs', 'reference', 'current.md'),
    '---\nname: ref-current\ndescription: 核对实现时使用\nmetadata:\n  relatedRules: "core/architecture"\n---\n\n# 当前实现\n',
  );
  await writeFile(
    join(root, 'uilo.config.json'),
    `${JSON.stringify(
      {
        rules: {
          sources: [
            { name: '公共规则', glob: 'docs/agents/**/*.md' },
            {
              name: '项目参考',
              desc: '核对实现时使用（非规则）',
              glob: 'docs/reference/**/*.md',
              index: 'docs/reference/index.md',
              optional: true,
            },
          ],
        },
      },
      null,
      2,
    )}\n`,
  );
  const built = run(root, ['build']);
  assert.equal(built.status, 0, built.stderr || built.stdout);
  await rm(join(root, 'docs', 'reference', 'index.md'));

  const result = run(root, ['check', '--only', 'rules,agents']);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.equal(existsSync(join(root, 'docs', 'reference', 'index.md')), false);

  await rm(join(root, 'AGENTS.md'));
  await writeFile(
    join(root, 'AGENTS.md'),
    '# 必读\n\n必须先完整阅读 [BOOTSTRAP.md](./BOOTSTRAP.md)，按其中流程完成子仓库同步与规则构建后再开始工作。\n\n> 本文件是受版本控制的初始化引导。运行 `uilo-agents-md build` 后会被完整规则覆盖；生成结果不提交，禁止手改。\n',
  );
  const resultAfterMinimal = run(root, ['check', '--only', 'rules,agents']);
  assert.equal(
    resultAfterMinimal.status,
    0,
    resultAfterMinimal.stderr || resultAfterMinimal.stdout,
  );
  assert.equal(existsSync(join(root, 'docs', 'reference', 'index.md')), false);
});

test('辅助索引的 relatedRules 无效时只读 check 仍失败', async (t) => {
  const root = await tempRoot();
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'docs', 'agents', 'core'), { recursive: true });
  await mkdir(join(root, 'docs', 'reference'), { recursive: true });
  await writeRule(root);
  await writeFile(
    join(root, 'docs', 'reference', 'bad.md'),
    '---\nname: ref-bad\ndescription: 核对实现时使用\nmetadata:\n  relatedRules: "core/missing"\n---\n\n# 错误引用\n',
  );
  const result = run(root, ['check', '--only', 'rules']);
  assert.equal(result.status, 1);
  assert.match(result.stderr, /relatedRules 指向不存在的规则：core\/missing/);
});
