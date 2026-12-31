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
    join(root, 'docs', 'agents', 'core', 'document-system.md'),
    rule('core-rules', '开始任务前读取。', '文档体系'),
  );
  await writeFile(
    join(root, 'docs', 'agents', 'core', 'function-split.md'),
    rule('engineering-function-split', '拆分函数时读取。', '函数拆分规范'),
  );
};

const makeProject = async (t, { build = true } = {}) => {
  const root = await mkdtemp(join(tmpdir(), 'uilo-agents-md-cli-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(join(root, 'docs', 'agents', 'core'), { recursive: true });
  await writeFile(join(root, 'docs', 'agents', 'AGENTS.md'), '# 规则\n');
  await writeRule(root);
  if (build) {
    const built = run(root, ['build']);
    assert.equal(built.status, 0, built.stderr);
  }
  return root;
};

const parseJson = (result) => JSON.parse(result.stdout);

test('帮助默认列出 build 与 check，并显示全局选项与示例', () => {
  const help = run(process.cwd(), ['--help']);
  assert.equal(help.status, 0);
  assert.match(help.stdout, /build \[options\]/);
  assert.match(help.stdout, /check \[options\]/);
  assert.doesNotMatch(help.stdout, /fix \[options\]|validate|check-i18n|check-sub-components/);
  assert.match(help.stdout, /\$ uilo-agents-md build --workspace/);

  const buildHelp = run(process.cwd(), ['build', '--help']);
  assert.equal(buildHelp.status, 0);
  assert.match(buildHelp.stdout, /--dry-run/);
  assert.match(buildHelp.stdout, /--workspace/);
  assert.doesNotMatch(buildHelp.stdout, /--lenient/);
  assert.match(buildHelp.stdout, /Global Options:/);

  const checkHelp = run(process.cwd(), ['check', '--help']);
  assert.equal(checkHelp.status, 0);
  assert.match(checkHelp.stdout, /--only <facets>/);
  assert.match(checkHelp.stdout, /--root <dir>/);
  assert.doesNotMatch(checkHelp.stdout, /--components/);
});

test('默认命令为 build 且 --json 只输出单个 JSON 文档', async (t) => {
  const root = await makeProject(t, { build: false });
  const result = run(root, ['--json']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const document = parseJson(result);
  assert.equal(document.schemaVersion, 1);
  assert.equal(document.command, 'build');
  assert.equal(document.ok, true);
  assert.deepEqual(document.facets, []);
  assert.deepEqual(document.summary, { errors: 0, warnings: 0, fixes: 1 });
  assert.equal(document.fixes[0].code, 'agents/generated');
  assert.equal(document.fixes[0].path, 'AGENTS.md');
});

test('全局选项可在命令前后，build 与 check 的 facet 选择生效', async (t) => {
  const root = await makeProject(t);
  const before = run(process.cwd(), ['--root', root, 'check', '--only', 'rules,agents', '--json']);
  assert.equal(before.status, 0, before.stderr);
  assert.equal(parseJson(before).command, 'check');
  assert.deepEqual(parseJson(before).facets, ['rules', 'agents']);

  const after = run(root, ['check', '--only', 'rules,agents', '--root', root, '--json']);
  assert.equal(after.status, 0, after.stderr);
  assert.deepEqual(parseJson(after).facets, ['rules', 'agents']);

  const implicit = run(process.cwd(), ['--root', root, '--json']);
  assert.equal(implicit.status, 0, implicit.stderr);
  assert.equal(parseJson(implicit).command, 'build');
});

test('check 只读、build --dry-run 不写盘、build 幂等', async (t) => {
  const root = await makeProject(t);
  const agentsFile = join(root, 'AGENTS.md');
  await appendFile(agentsFile, '\n人工改动\n');
  const original = await readFile(agentsFile, 'utf8');

  const check = run(root, ['check', '--only', 'agents', '--json']);
  assert.equal(check.status, 1);
  const checked = parseJson(check);
  assert.equal(checked.command, 'check');
  assert.equal(checked.ok, false);
  assert.deepEqual(checked.facets, ['agents']);
  assert.equal(checked.diagnostics[0].code, 'agents/outdated');
  assert.equal(checked.diagnostics[0].path, 'AGENTS.md');
  assert.equal(checked.diagnostics[0].fixable, true);
  assert.equal(await readFile(agentsFile, 'utf8'), original);

  const dry = run(root, ['build', '--dry-run', '--json']);
  assert.equal(dry.status, 1);
  const dryDocument = parseJson(dry);
  assert.equal(dryDocument.command, 'build');
  assert.equal(dryDocument.dryRun, true);
  assert.equal(dryDocument.ok, false);
  assert.equal(dryDocument.summary.fixes, 1);
  assert.equal(dryDocument.fixes[0].action, 'update');
  assert.equal(await readFile(agentsFile, 'utf8'), original);

  const built = run(root, ['build', '--json']);
  assert.equal(built.status, 0, built.stderr);
  const builtDocument = parseJson(built);
  assert.equal(builtDocument.command, 'build');
  assert.equal(builtDocument.ok, true);
  assert.equal(builtDocument.summary.fixes, 1);
  assert.equal(builtDocument.fixes[0].code, 'agents/updated');
  assert.match(await readFile(agentsFile, 'utf8'), /uilo-agents-md build/);

  const again = run(root, ['build', '--json']);
  assert.equal(again.status, 0, again.stderr);
  const againDocument = parseJson(again);
  assert.deepEqual(againDocument.summary, { errors: 0, warnings: 0, fixes: 0 });
  assert.deepEqual(againDocument.fixes, []);
});

test('按配置构建多个规则文档目标，check 同时校验', async (t) => {
  const root = await makeProject(t, { build: false });
  await writeFile(
    join(root, 'uilo.config.json'),
    JSON.stringify({ rules: { always: [], outputs: ['AGENTS.md', 'CLAUDE.md'] } }),
  );

  const built = run(root, ['build', '--json']);
  assert.equal(built.status, 0, built.stderr);
  const builtDocument = parseJson(built);
  assert.deepEqual(builtDocument.fixes.map((item) => item.path).sort(), ['AGENTS.md', 'CLAUDE.md']);
  const agents = await readFile(join(root, 'AGENTS.md'), 'utf8');
  const claude = await readFile(join(root, 'CLAUDE.md'), 'utf8');
  assert.equal(claude, agents);

  const checked = run(root, ['check', '--only', 'agents,rules', '--json']);
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(parseJson(checked).ok, true);

  const claudeFile = join(root, 'CLAUDE.md');
  await rm(claudeFile);
  const missing = run(root, ['check', '--only', 'agents', '--json']);
  assert.equal(missing.status, 1);
  assert.equal(parseJson(missing).diagnostics[0].path, 'CLAUDE.md');
  assert.equal(await readFile(claudeFile, 'utf8').catch(() => null), null);

  // 只配置 CLAUDE.md 时，rules 结构校验以它作为规则文档。
  await writeFile(
    join(root, 'uilo.config.json'),
    JSON.stringify({ rules: { always: [], outputs: ['CLAUDE.md'] } }),
  );
  await rm(join(root, 'AGENTS.md'));
  const claudeOnly = run(root, ['build', '--json']);
  assert.equal(claudeOnly.status, 0, claudeOnly.stderr);
  const claudeCheck = run(root, ['check', '--only', 'rules,agents', '--json']);
  assert.equal(claudeCheck.status, 0, claudeCheck.stderr);
});

test('rules.limit 控制 build 与 check 的正文体积上限', async (t) => {
  const root = await makeProject(t, { build: false });
  const writeLimit = (limit) =>
    writeFile(join(root, 'uilo.config.json'), JSON.stringify({ rules: { always: [], limit } }));

  await writeLimit(30000);
  const raised = run(root, ['build', '--json']);
  assert.equal(raised.status, 0, raised.stderr);
  assert.equal(parseJson(raised).ok, true);

  await writeLimit(10);
  const lowered = run(root, ['build', '--json']);
  assert.equal(lowered.status, 1);
  assert.match(lowered.stdout, /超过 10 字节/);
  assert.match(lowered.stdout, /rules\.limit 可调整/);

  const checked = run(root, ['check', '--only', 'rules', '--json']);
  assert.equal(checked.status, 1);
  assert.match(checked.stdout, /超过 10 字节/);
});

test('非法 outputs 配置使构建和校验失败', async (t) => {
  const root = await makeProject(t, { build: false });
  await writeFile(
    join(root, 'uilo.config.json'),
    JSON.stringify({ rules: { always: [], outputs: ['OTHER.md'] } }),
  );
  const built = run(root, ['build', '--json']);
  assert.equal(built.status, 1);
  assert.match(parseJson(built).diagnostics[0].message, /outputs 只支持/);

  const checked = run(root, ['check', '--only', 'rules,agents', '--json']);
  assert.equal(checked.status, 1);
  assert.match(checked.stdout, /outputs 只支持/);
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

test('旧命令与旧兼容选项已移除', async (t) => {
  const root = await makeProject(t);
  const removedCommands = [
    ['fix', '--only', 'agents'],
    ['validate'],
    ['check-rules'],
    ['index', '--check'],
    ['agents', '--write'],
    ['check-i18n'],
    ['check-sub-components'],
  ];
  for (const args of removedCommands) {
    const result = run(root, args);
    assert.equal(result.status, 2, args.join(' '));
    assert.match(result.stderr, /^error: /);
  }
  const removedOptions = [
    ['build', '--lenient'],
    ['check', '--components', 'basic'],
    ['build', '--no-local'],
    ['check', '--state', 'tmp'],
  ];
  for (const args of removedOptions) {
    const result = run(root, args);
    assert.equal(result.status, 2, args.join(' '));
    assert.match(result.stderr, /^error: /);
  }
});
