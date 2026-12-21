import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { appendFile, mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');
const run = (cwd, args = []) =>
  spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });

const writeRule = async (root) => {
  const rule = (name, description, title) =>
    `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${title}\n`;
  await writeFile(
    join(root, 'docs', 'agents', 'core', '规则体系.md'),
    rule('core-rules', '开始任务前读取。', '规则体系'),
  );
  await writeFile(
    join(root, 'docs', 'agents', 'core', '函数拆分规范.md'),
    rule('core-function-split', '拆分函数时读取。', '函数拆分规范'),
  );
};

const makeProject = async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'uilo-rules-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'docs', 'agents', 'core'), { recursive: true });
  await writeFile(join(root, 'docs', 'agents', 'AGENTS.md'), '# 规则\n');
  await writeRule(root);
  const fixed = run(root, ['fix', '--only', 'agents']);
  assert.equal(fixed.status, 0, fixed.stderr);
  return root;
};

const parseJson = (result) => JSON.parse(result.stdout);

test('帮助只列出 check / fix 并显示全局选项与示例', () => {
  const help = run(process.cwd(), ['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /check \[options\]/);
  assert.match(help.stdout, /fix \[options\]/);
  assert.doesNotMatch(help.stdout, /validate\|v|check-i18n|check-sub-components/);
  assert.match(help.stdout, /\$ uilo-rules check --only rules,agents --json/);

  const checkHelp = run(process.cwd(), ['check', '--help']);
  assert.equal(checkHelp.status, 0);
  assert.match(checkHelp.stdout, /--only <facets>/);
  assert.match(checkHelp.stdout, /Global Options:/);
  assert.match(checkHelp.stdout, /--root <dir>/);
});

test('默认命令为 check 且 --json 只输出单个 JSON 文档', async (t) => {
  const root = await makeProject(t);
  const result = run(root, ['--json']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const document = parseJson(result);
  assert.equal(document.schemaVersion, 1);
  assert.equal(document.command, 'check');
  assert.equal(document.ok, true);
  assert.deepEqual(document.facets, ['rules', 'agents', 'components', 'i18n']);
  assert.equal(document.summary.errors, 0);
  assert.equal(document.summary.fixes, 0);
  assert.equal(
    document.summary.warnings,
    document.diagnostics.filter((item) => item.severity === 'warning').length,
  );
  assert.equal(document.diagnostics.filter((item) => item.severity === 'error').length, 0);
});

test('全局选项可在命令前后，facet 选择生效', async (t) => {
  const root = await makeProject(t);
  const before = run(process.cwd(), ['--root', root, 'check', '--only', 'rules,agents', '--json']);
  assert.equal(before.status, 0, before.stderr);
  assert.deepEqual(parseJson(before).facets, ['rules', 'agents']);

  const after = run(root, ['check', '--only', 'rules,agents', '--root', root, '--json']);
  assert.equal(after.status, 0, after.stderr);
  assert.deepEqual(parseJson(after).facets, ['rules', 'agents']);

  const implicit = run(process.cwd(), ['--root', root, '--json']);
  assert.equal(implicit.status, 0, implicit.stderr);
  assert.equal(parseJson(implicit).command, 'check');
});

test('check 只读、fix --dry-run 不写盘、fix 幂等', async (t) => {
  const root = await makeProject(t);
  const agentsFile = join(root, 'AGENTS.md');
  await appendFile(agentsFile, '\n人工改动\n');
  const original = await readFile(agentsFile, 'utf8');

  const check = run(root, ['check', '--only', 'agents', '--json']);
  assert.equal(check.status, 1);
  const checked = parseJson(check);
  assert.equal(checked.ok, false);
  assert.deepEqual(checked.facets, ['agents']);
  assert.equal(checked.diagnostics[0].code, 'agents/outdated');
  assert.equal(checked.diagnostics[0].path, 'AGENTS.md');
  assert.equal(checked.diagnostics[0].fixable, true);
  assert.equal(await readFile(agentsFile, 'utf8'), original);

  const dry = run(root, ['fix', '--only', 'agents', '--dry-run', '--json']);
  assert.equal(dry.status, 1);
  const dryDocument = parseJson(dry);
  assert.equal(dryDocument.command, 'fix');
  assert.equal(dryDocument.dryRun, true);
  assert.equal(dryDocument.summary.fixes, 1);
  assert.equal(dryDocument.fixes[0].action, 'update');
  assert.equal(await readFile(agentsFile, 'utf8'), original);

  const fixed = run(root, ['fix', '--only', 'agents', '--json']);
  assert.equal(fixed.status, 0, fixed.stderr);
  const fixedDocument = parseJson(fixed);
  assert.equal(fixedDocument.command, 'fix');
  assert.equal(fixedDocument.ok, true);
  assert.equal(fixedDocument.summary.fixes, 1);
  assert.equal(fixedDocument.fixes[0].code, 'agents/updated');
  assert.notEqual(await readFile(agentsFile, 'utf8'), original);

  const again = run(root, ['fix', '--only', 'agents', '--json']);
  assert.equal(again.status, 0, again.stderr);
  const againDocument = parseJson(again);
  assert.deepEqual(againDocument.summary, { errors: 0, warnings: 0, fixes: 0 });
  assert.deepEqual(againDocument.fixes, []);
});

test('用法错误、未知选项与 facet 冲突返回退出码 2', async (t) => {
  const root = await makeProject(t);
  const unknownFacet = run(root, ['check', '--only', 'bogus']);
  assert.equal(unknownFacet.status, 2);
  assert.match(unknownFacet.stderr, /Unknown facet/);

  const conflict = run(root, ['check', '--only', 'rules', '--skip', 'rules']);
  assert.equal(conflict.status, 2);
  assert.match(conflict.stderr, /both included and skipped/);

  const unknownOption = run(root, ['check', '--bogus']);
  assert.equal(unknownOption.status, 2);
  assert.match(unknownOption.stderr, /unknown option/);
});

test('旧命令兼容适配器输出弃用提示且 JSON 仍可解析', async (t) => {
  const root = await makeProject(t);
  const result = run(root, ['validate', '--json']);
  assert.equal(result.status, 0, result.stderr);
  const document = parseJson(result);
  assert.equal(document.command, 'check');
  assert.deepEqual(document.facets, ['rules']);
  assert.match(result.stderr, /deprecated/);
});
