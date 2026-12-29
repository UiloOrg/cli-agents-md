import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { runCheck } from '../src/check-runner.mjs';
import {
  buildRuleDocuments,
  collectRuleSources,
  composeAgents,
  readRulesConfig,
  ruleIndexEntryCount,
  validateRules,
} from '../src/index.mjs';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');

const makeRoot = (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-kinds-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
};

const write = (root, rel, content) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const front = ({ name, description, ...extra }, body = '# 文档\n') => {
  const lines = ['---', `name: ${name}`, `description: ${description}`];
  for (const [key, value] of Object.entries(extra)) {
    lines.push(`${key}: ${Array.isArray(value) ? `[${value.join(', ')}]` : value}`);
  }
  return `${lines.join('\n')}\n---\n\n${body}`;
};

const writeConfig = (root, rules) => {
  write(root, 'uilo.config.json', JSON.stringify({ rules: { always: [], ...rules } }));
};

const nonRuleSources = [
  {
    name: '项目参考',
    desc: '核对接口与当前实现时使用（非规则）',
    glob: 'docs/reference/**/*.md',
    kind: 'reference',
    index: '.kilo/generated/reference-index.md',
  },
  {
    name: '操作手册',
    desc: '执行发布流程时使用（非规则）',
    glob: 'docs/runbooks/**/*.md',
    kind: 'runbook',
    index: '.kilo/generated/runbook-index.md',
  },
  {
    name: '项目记录',
    desc: '仅查看进度、缺口与状态时使用（非规则）',
    glob: 'docs/records/**/*.md',
    kind: 'record',
    index: '.kilo/generated/records-index.md',
  },
];

const writeKindsFixture = (root) => {
  write(
    root,
    'docs/agents/core/a.md',
    front({ name: 'rule-a', description: '规则 A：必须遵守 A' }, '# A\n\n必须遵守 A。\n'),
  );
  write(
    root,
    'docs/reference/api-current.md',
    front(
      {
        name: 'ref-api',
        description: '核对 API 当前字段时使用',
        relatedRules: ['core/a'],
        questions: ['API 当前字段是什么', 'API 默认超时是多少'],
        keywords: ['API', 'timeout'],
        updated: '2026-12-29',
      },
      '# API 当前\n\n实现细节。\n',
    ),
  );
  write(
    root,
    'docs/runbooks/release.md',
    front(
      { name: 'run-release', description: '执行发布时使用', relatedRules: ['core/a'] },
      '# 发布\n\n先 build。\n',
    ),
  );
  write(
    root,
    'docs/records/status.md',
    front(
      {
        name: 'rec-status',
        description: '查看发布进度时使用',
        relatedRules: ['core/a'],
        updated: '2026-12-29',
        source: 'scripts/release-gate.mjs',
        verify: 'node scripts/release-gate.mjs --check',
      },
      '# 状态\n\n已完成 3 项。\n',
    ),
  );
  writeConfig(root, {
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }, ...nonRuleSources],
  });
};

test('非规则源配置：kind/desc/index 校验与 inline/custom 互斥', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/reference/a.md', front({ name: 'ref-a', description: '参考' }));
  writeConfig(root, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md', optional: true },
      {
        name: '项目参考',
        glob: 'docs/reference/**/*.md',
        kind: 'unknown',
        index: '.kilo/generated/r.md',
      },
      {
        name: '缺说明',
        glob: 'docs/reference/**/*.md',
        kind: 'reference',
        index: '.kilo/generated/r.md',
      },
      { name: '缺索引', glob: 'docs/reference/**/*.md', kind: 'reference', desc: '说明' },
      {
        name: '非法索引',
        glob: 'docs/reference/**/*.md',
        kind: 'reference',
        desc: '说明',
        index: '../x.md',
      },
      {
        name: 'inline 非规则',
        glob: 'docs/reference/**/*.md',
        kind: 'reference',
        desc: '说明',
        index: '.kilo/generated/r.md',
        inline: true,
      },
      {
        name: 'custom 非规则',
        glob: 'docs/reference/**/*.md',
        kind: 'reference',
        desc: '说明',
        index: '.kilo/generated/r.md',
        custom: true,
      },
    ],
  });
  const { error } = readRulesConfig(root);
  assert.match(error, /kind 只支持/);
  assert.match(error, /非规则源必须提供触发说明/);
  assert.match(error, /非规则源必须提供生成索引路径/);
  assert.match(error, /index 必须是仓库内 \.md 相对路径/);
  assert.match(error, /inline 仅规则源可用/);
  assert.match(error, /custom 仅规则源可用/);
});

test('非规则源拆出规则索引，只生成一行入口和独立索引文件', (t) => {
  const root = makeRoot(t);
  writeKindsFixture(root);
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  assert.equal(config.totalLimit, 32 * 1024);
  assert.equal(config.indexLimit, 120);
  assert.equal(config.purity, false);

  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.entries.map((entry) => entry.id),
    ['core/a'],
  );
  assert.deepEqual(
    scan.auxiliaryGroups.map((group) => [group.kind, group.name, group.entries.map((e) => e.id)]),
    [
      ['reference', '项目参考', ['api-current']],
      ['runbook', '操作手册', ['release']],
      ['record', '项目记录', ['status']],
    ],
  );

  const agents = composeAgents(root, scan.entries, config);
  assert.match(agents, /规则 A：必须遵守 A/);
  assert.doesNotMatch(agents, /## 非规则文档入口/);
  // 关联指针挂在规则条目下，不单独抢规则索引层级
  assert.match(agents, /- `core\/a` — 规则 A：必须遵守 A/);
  assert.match(agents, / {2}- ↳ 参考：`\.kilo\/generated\/reference-index\.md`（相关 1 项）/);
  assert.match(agents, / {2}- ↳ 手册：`\.kilo\/generated\/runbook-index\.md`（相关 1 项）/);
  assert.match(agents, / {2}- ↳ 记录：`\.kilo\/generated\/records-index\.md`（相关 1 项）/);
  assert.doesNotMatch(agents, /ref-api/);
  assert.doesNotMatch(agents, /docs\/reference\/api-current\.md/);
  assert.doesNotMatch(agents, /核对 API 当前字段时使用/);
  assert.doesNotMatch(agents, /已完成 3 项/);
  assert.doesNotMatch(agents, /## 按需索引[\s\S]*ref-api/);

  const changes = buildRuleDocuments(root, [], config);
  assert.deepEqual(
    changes.map((change) => change.path).sort(),
    [
      'AGENTS.md',
      '.kilo/generated/records-index.md',
      '.kilo/generated/reference-index.md',
      '.kilo/generated/runbook-index.md',
    ].sort(),
  );
  const refIndex = fs.readFileSync(path.join(root, '.kilo/generated/reference-index.md'), 'utf8');
  assert.match(refIndex, /kind: reference/);
  assert.match(refIndex, /api-current/);
  assert.match(refIndex, /docs\/reference\/api-current\.md/);
  assert.match(refIndex, /核对 API 当前字段时使用/);
  assert.match(refIndex, /关联规则：`core\/a`/);
  assert.match(refIndex, /适用问题：API 当前字段是什么；API 默认超时是多少/);
  assert.match(refIndex, /关键词：API、timeout/);
  assert.match(refIndex, /更新时间：2026-12-29/);
  assert.doesNotMatch(refIndex, /rule-a|规则 A：必须遵守/);
  const recordIndex = fs.readFileSync(path.join(root, '.kilo/generated/records-index.md'), 'utf8');
  assert.match(recordIndex, /`status` — 查看发布进度时使用/);
  assert.match(recordIndex, /kind: record/);
  assert.match(recordIndex, /关联规则：`core\/a`/);
  assert.match(recordIndex, /更新时间：2026-12-29/);
  assert.match(recordIndex, /来源：scripts\/release-gate\.mjs/);
  assert.match(recordIndex, /核验：node scripts\/release-gate\.mjs --check/);

  const agentsAfter = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.equal(agentsAfter, agents);
  assert.equal(ruleIndexEntryCount(scan), 1);
  assert.deepEqual(validateRules(root).errors, []);
});

test('build 后 check 通过；参考/记录/索引变更会触发 agents check 失败并可重建', (t) => {
  const root = makeRoot(t);
  writeKindsFixture(root);
  const built = spawnSync(process.execPath, [cli, 'build', '--root', root, '--json'], {
    encoding: 'utf8',
  });
  assert.equal(built.status, 0, built.stderr || built.stdout);
  const ok = spawnSync(
    process.execPath,
    [cli, 'check', '--only', 'agents', '--root', root, '--json'],
    { encoding: 'utf8' },
  );
  assert.equal(ok.status, 0, ok.stderr || ok.stdout);

  write(
    root,
    'docs/records/status.md',
    front(
      {
        name: 'rec-status',
        description: '查看发布进度时使用（已更新）',
        relatedRules: ['core/a'],
        updated: '2026-12-29',
        verify: 'node scripts/release-gate.mjs --check',
      },
      '# 状态\n\n已完成 4 项。\n',
    ),
  );
  const stale = spawnSync(
    process.execPath,
    [cli, 'check', '--only', 'agents', '--root', root, '--json'],
    { encoding: 'utf8' },
  );
  assert.equal(stale.status, 1, stale.stdout);
  assert.match(stale.stdout, /records-index\.md/);

  fs.rmSync(path.join(root, '.kilo/generated/reference-index.md'));
  const rebuilt = spawnSync(process.execPath, [cli, 'build', '--root', root, '--json'], {
    encoding: 'utf8',
  });
  assert.equal(rebuilt.status, 0, rebuilt.stderr || rebuilt.stdout);
  assert.match(
    fs.readFileSync(path.join(root, '.kilo/generated/records-index.md'), 'utf8'),
    /查看发布进度时使用（已更新）/,
  );
  assert.ok(fs.existsSync(path.join(root, '.kilo/generated/reference-index.md')));
});

test('非规则源可选缺失：不生成入口与索引且不报错', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  writeConfig(root, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      {
        name: '项目参考',
        desc: '参考时读',
        glob: 'docs/reference/**/*.md',
        kind: 'reference',
        index: '.kilo/generated/reference-index.md',
        optional: true,
      },
    ],
  });
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(scan.auxiliaryGroups, []);
  const agents = composeAgents(root, scan.entries, config);
  assert.doesNotMatch(agents, /非规则文档入口/);
  buildRuleDocuments(root, [], config);
  assert.ok(!fs.existsSync(path.join(root, '.kilo/generated/reference-index.md')));
});

test('参考/记录文档数量不增加 AGENTS.md 大小与规则索引条目', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(
    root,
    'docs/reference/ref-001.md',
    front({ name: 'ref-001', description: '参考一', relatedRules: ['core/a'] }),
  );
  writeConfig(root, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      {
        name: '项目参考',
        desc: '核对接口时读（非规则）',
        glob: 'docs/reference/**/*.md',
        kind: 'reference',
        index: '.kilo/generated/reference-index.md',
      },
    ],
  });
  const beforeConfig = readRulesConfig(root);
  const beforeScan = collectRuleSources(root, beforeConfig, { useCache: false });
  const beforeAgents = composeAgents(root, beforeScan.entries, beforeConfig);
  const beforeEntries = ruleIndexEntryCount(beforeScan);

  for (let i = 2; i <= 30; i += 1) {
    const id = String(i).padStart(3, '0');
    write(
      root,
      `docs/reference/ref-${id}.md`,
      front({ name: `ref-${id}`, description: `参考 ${i}`, relatedRules: ['core/a'] }),
    );
  }
  const afterConfig = readRulesConfig(root);
  const afterScan = collectRuleSources(root, afterConfig, { useCache: false });
  const afterAgents = composeAgents(root, afterScan.entries, afterConfig);
  assert.equal(ruleIndexEntryCount(afterScan), beforeEntries);
  // 关联指针只按规则聚合计数，不随文档数线性展开；AGENTS.md 不包含逐篇文档信息
  assert.ok(Buffer.byteLength(afterAgents, 'utf8') - Buffer.byteLength(beforeAgents, 'utf8') <= 16);
  assert.match(afterAgents, /↳ 参考：`\.kilo\/generated\/reference-index\.md`（相关 30 项）/);
  assert.doesNotMatch(afterAgents, /ref-001|ref-030|docs\/reference/);
  buildRuleDocuments(root, [], afterConfig);
  const indexText = fs.readFileSync(path.join(root, '.kilo/generated/reference-index.md'), 'utf8');
  assert.match(indexText, /ref-001/);
  assert.match(indexText, /ref-030/);
});

test('关联元数据校验：缺少 relatedRules、未知规则 ID、记录缺少 updated/verify 均失败', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(root, 'docs/reference/orphan.md', front({ name: 'ref-orphan', description: '无关联参考' }));
  write(
    root,
    'docs/reference/bad-rel.md',
    front({ name: 'ref-bad-rel', description: '错误关联', relatedRules: ['core/missing'] }),
  );
  write(
    root,
    'docs/records/bad-record.md',
    front({ name: 'rec-bad', description: '缺元数据记录', relatedRules: ['core/a'] }),
  );
  writeConfig(root, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      {
        name: '项目参考',
        desc: '看参考',
        glob: 'docs/reference/**/*.md',
        kind: 'reference',
        index: '.kilo/generated/reference-index.md',
      },
      {
        name: '项目记录',
        desc: '看记录',
        glob: 'docs/records/**/*.md',
        kind: 'record',
        index: '.kilo/generated/records-index.md',
      },
    ],
  });
  const errors = validateRules(root).errors.join('\n');
  assert.match(errors, /orphan\.md: 非规则文档必须提供 relatedRules/);
  assert.match(errors, /bad-rel\.md: relatedRules 指向不存在的规则 ID：core\/missing/);
  assert.match(errors, /bad-record\.md: 记录文档必须提供 updated/);
  assert.match(errors, /bad-record\.md: 记录文档必须提供 verify/);
});

test('always 与非规则源、custom 目标非规则源、总数/索引数/纯度限制均校验', (t) => {
  const root = makeRoot(t);
  writeKindsFixture(root);
  writeConfig(root, {
    always: ['docs/reference/api-current.md'],
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }, ...nonRuleSources],
  });
  let result = runCheck({ root, only: 'rules' });
  assert.ok(result.diagnostics.some((d) => /always 只能选择规则文档/.test(d.message)));

  writeConfig(root, {
    always: ['api-current'],
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }, ...nonRuleSources],
  });
  result = runCheck({ root, only: 'rules' });
  assert.ok(result.diagnostics.some((d) => /always 只能选择规则文档/.test(d.message)));

  write(
    root,
    'docs/agents.custom/ref.md',
    front({ name: 'custom-ref', description: '项目差异：参考' }),
  );
  writeConfig(root, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      {
        name: '定制参考',
        glob: 'docs/agents.custom/**/*.md',
        custom: { target: '项目参考' },
      },
      ...nonRuleSources,
    ],
  });
  result = runCheck({ root, only: 'rules' });
  assert.ok(result.diagnostics.some((d) => /target 必须是规则源/.test(d.message)));

  writeKindsFixture(root);
  writeConfig(root, {
    limit: 100000,
    totalLimit: 50,
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }, ...nonRuleSources],
  });
  result = runCheck({ root, only: 'rules' });
  assert.ok(result.diagnostics.some((d) => /规则文档总大小超过 50 字节/.test(d.message)));

  writeConfig(root, {
    indexLimit: 0,
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }, ...nonRuleSources],
  });
  result = runCheck({ root, only: 'rules' });
  assert.ok(result.diagnostics.some((d) => /indexLimit 必须是正整数/.test(d.message)));

  write(
    root,
    'docs/agents/core/a.md',
    front({ name: 'rule-a', description: '规则 A' }, '# A\n\n当前实现是临时状态。\n'),
  );
  write(root, 'docs/agents/core/b.md', front({ name: 'rule-b', description: '规则 B' }));
  writeConfig(root, {
    indexLimit: 1,
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }],
  });
  result = runCheck({ root, only: 'rules' });
  assert.ok(result.diagnostics.some((d) => /按需索引条目超过 1 条/.test(d.message)));

  writeConfig(root, {
    purity: true,
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }],
  });
  result = runCheck({ root, only: 'rules' });
  assert.ok(result.diagnostics.some((d) => /疑似状态\/记录内容「当前实现」/.test(d.message)));
  assert.throws(() => buildRuleDocuments(root, [], readRulesConfig(root)), /疑似状态\/记录内容/);
});

test('默认源内置共享与本机非规则源，生成索引不被扫描且重复构建幂等', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(
    root,
    'docs/reference/ref.md',
    front({ name: 'ref', description: '参考', relatedRules: ['core/a'] }),
  );
  write(
    root,
    'docs/runbooks/release.md',
    front({ name: 'run', description: '手册', relatedRules: ['core/a'] }),
  );
  write(
    root,
    'docs/records/status.md',
    front({
      name: 'rec',
      description: '记录',
      relatedRules: ['core/a'],
      updated: '2026-12-29',
      verify: 'test -f docs/records/status.md',
    }),
  );
  write(
    root,
    'docs/reference.local/env.md',
    front({ name: 'ref-local', description: '本机参考', relatedRules: ['core/a'] }),
  );
  write(
    root,
    'docs/runbooks.local/setup.md',
    front({ name: 'run-local', description: '本机手册', relatedRules: ['core/a'] }),
  );
  write(
    root,
    'docs/records.local/status.md',
    front({
      name: 'rec-local',
      description: '本机记录',
      relatedRules: ['core/a'],
      updated: '2026-12-29',
      verify: 'test -f docs/records.local/status.md',
    }),
  );

  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  assert.equal(config.limit, 16384);
  assert.equal(config.totalLimit, 32768);
  assert.equal(config.indexLimit, 120);
  assert.equal(config.purity, false);
  const first = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(first.errors, []);
  assert.deepEqual(
    first.auxiliaryGroups.map((group) => [group.kind, group.name, group.index]),
    [
      ['reference', '项目参考', 'docs/reference/index.md'],
      ['runbook', '操作手册', 'docs/runbooks/index.md'],
      ['record', '项目记录', 'docs/records/index.md'],
      ['reference', '本地参考', 'docs/reference.local/index.md'],
      ['runbook', '本地手册', 'docs/runbooks.local/index.md'],
      ['record', '本地记录', 'docs/records.local/index.md'],
    ],
  );
  assert.equal(first.auxiliaryEntries.length, 6);
  const agents = composeAgents(root, first.entries, config);
  assert.match(agents, /↳ 参考：`docs\/reference\/index\.md`（相关 1 项）/);
  assert.match(agents, /↳ 手册：`docs\/runbooks\/index\.md`（相关 1 项）/);
  assert.match(agents, /↳ 记录：`docs\/records\/index\.md`（相关 1 项）/);
  assert.match(agents, /↳ 参考：`docs\/reference\.local\/index\.md`（相关 1 项）/);
  assert.match(agents, /↳ 手册：`docs\/runbooks\.local\/index\.md`（相关 1 项）/);
  assert.match(agents, /↳ 记录：`docs\/records\.local\/index\.md`（相关 1 项）/);

  const built = buildRuleDocuments(root, [], config);
  assert.deepEqual(
    built.map((change) => change.path).sort(),
    [
      'docs/reference/index.md',
      'docs/runbooks/index.md',
      'docs/records/index.md',
      'docs/reference.local/index.md',
      'docs/runbooks.local/index.md',
      'docs/records.local/index.md',
      'AGENTS.md',
    ].sort(),
  );
  const secondConfig = readRulesConfig(root);
  const second = collectRuleSources(root, secondConfig, { useCache: false });
  assert.deepEqual(second.errors, []);
  assert.equal(second.auxiliaryEntries.length, 6);
  assert.equal(
    second.auxiliaryEntries.some((entry) => entry.path.endsWith('/index.md')),
    false,
  );
  assert.deepEqual(buildRuleDocuments(root, [], secondConfig), []);
  assert.deepEqual(validateRules(root).errors, []);
});
