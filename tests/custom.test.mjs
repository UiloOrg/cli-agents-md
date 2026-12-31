import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { defaultRules } from '@uilo/config/rules';

import { runAgents } from '../src/agents.mjs';
import { collectRuleSources, composeAgents, readRulesConfig } from '../src/index.mjs';

const makeRoot = (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-custom-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
};

const write = (root, rel, content) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const front = ({ name, description }, body = '# 文档\n') =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n${body}`;

const writeConfig = (root, rules) => {
  write(root, 'uilo.config.json', JSON.stringify({ rules: { always: [], ...rules } }));
};

const baseSources = (overrides = {}) => [
  {
    name: '公共规则',
    glob: 'docs/agents/**/*.md',
    exclude: ['**/README.md', '**/AGENTS.md'],
    ...overrides.public,
  },
  {
    name: '项目定制',
    custom: true,
    glob: 'docs/agents.custom/**/*.md',
    exclude: ['**/README.md', '**/AGENTS.md'],
    optional: true,
    ...overrides.custom,
  },
];

const seedBase = (root) => {
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }, '# A\n'));
  write(root, 'docs/agents/core/b.md', front({ name: 'rule-b', description: '规则 B' }, '# B\n'));
};

const seedCustom = (root) => {
  write(
    root,
    'docs/agents.custom/core/a.md',
    front({ name: 'rule-a-custom', description: '项目差异：规则 A' }, '# A 差异\n'),
  );
  write(
    root,
    'docs/agents.custom/core/b.md',
    front({ name: 'rule-b-custom', description: '项目差异：规则 B' }, '# B 差异\n'),
  );
};

test('custom: true 默认绑定公共规则，同名定制进入索引并生成强制绑定文本', (t) => {
  const root = makeRoot(t);
  seedBase(root);
  seedCustom(root);
  writeConfig(root, { sources: baseSources() });
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.groups.map((group) => [group.name, group.entries.map((entry) => entry.id)]),
    [
      ['公共规则', ['core/a', 'core/b']],
      ['项目定制', ['core/a', 'core/b']],
    ],
  );
  assert.deepEqual(scan.customBindings, [{ source: '项目定制', target: '公共规则' }]);
  const agents = composeAgents(root, scan.entries, config);
  assert.match(
    agents,
    /规则绑定（强制）：\n\n- 「项目定制」↔「公共规则」：同名 ID 必须成对读取；命中其中任一条时必须同时读取该 ID 在两组下的全部条目（无论位于必读门禁还是按需索引），缺少任一视为未执行该规则。/,
  );
  assert.ok(agents.indexOf('规则绑定（强制）') < agents.indexOf('### 公共规则'));
  assert.match(agents, /### 项目定制[\s\S]*- `rule-a-custom` — 项目差异：规则 A — `core\/a`/);
});

test('always 同名 ID 同时写入门禁，定制源有命中条目时仍生成绑定文本', (t) => {
  const root = makeRoot(t);
  seedBase(root);
  seedCustom(root);
  writeConfig(root, { always: ['core/a'], sources: baseSources() });
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.alwaysEntries.map((entry) => entry.path),
    ['docs/agents/core/a.md', 'docs/agents.custom/core/a.md'],
  );
  const agents = composeAgents(root, scan.entries, config);
  assert.match(agents, /先输出必读清单（`core\/a`）/);
  assert.ok(agents.includes(`- \`${path.join(root, 'docs/agents/core/a.md')}\` — 启动必读全文。`));
  assert.ok(
    agents.includes(`- \`${path.join(root, 'docs/agents.custom/core/a.md')}\` — 启动必读全文。`),
  );
  assert.match(agents, /规则绑定（强制）：/);
  assert.doesNotMatch(agents, /### 项目定制[\s\S]*- `rule-a-custom` —/);
  assert.match(agents, /### 项目定制[\s\S]*- `rule-b-custom` — 项目差异：规则 B — `core\/b`/);
});

test('无定制文档时不生成绑定文本', (t) => {
  const root = makeRoot(t);
  seedBase(root);
  writeConfig(root, { sources: baseSources() });
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(scan.customBindings, []);
  assert.doesNotMatch(composeAgents(root, scan.entries, config), /规则绑定/);
});

test('custom.target 可指向项目规则并生成对应绑定文本', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents.project/p.md', front({ name: 'rule-p', description: '项目规则 P' }));
  write(
    root,
    'docs/agents.project.custom/p.md',
    front({ name: 'rule-p-custom', description: '项目差异：项目规则 P' }),
  );
  writeConfig(root, {
    sources: [
      {
        name: '项目规则',
        glob: 'docs/agents.project/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
      },
      {
        name: '项目规则定制',
        custom: { target: '项目规则' },
        glob: 'docs/agents.project.custom/**/*.md',
        exclude: ['**/README.md', '**/AGENTS.md'],
        optional: true,
      },
    ],
  });
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(scan.customBindings, [{ source: '项目规则定制', target: '项目规则' }]);
  assert.match(
    composeAgents(root, scan.entries, config),
    /- 「项目规则定制」↔「项目规则」：同名 ID 必须成对读取；/,
  );
});

test('默认源扫描私有规则且不被项目定制重复命中', (t) => {
  const root = makeRoot(t);
  seedBase(root);
  write(
    root,
    'docs/agents.custom/private/security/凭据.md',
    front({ name: 'private-cred', description: '私有凭据规则' }),
  );
  write(
    root,
    'docs/agents.custom/core/a.md',
    front({ name: 'rule-a-custom', description: '项目差异：规则 A' }),
  );
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  const privateGroup = scan.groups.find((group) => group.name === '私有规则');
  assert.deepEqual(
    privateGroup.entries.map((entry) => entry.path),
    ['docs/agents.custom/private/security/凭据.md'],
  );
  const customGroup = scan.groups.find((group) => group.name === '项目定制');
  assert.deepEqual(
    customGroup.entries.map((entry) => entry.path),
    ['docs/agents.custom/core/a.md'],
  );
  assert.ok(defaultRules.sources.some((source) => source.name === '私有规则'));
});

test('target 缺失、类型不合法、custom+inline 互斥与非法形状报错', (t) => {
  const missing = makeRoot(t);
  write(missing, 'docs/agents.custom/core/a.md', front({ name: 'c', description: '项目差异：A' }));
  writeConfig(missing, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      { name: '项目定制', custom: true, glob: 'docs/agents.custom/**/*.md' },
    ],
  });
  const missingConfig = readRulesConfig(missing);
  const missingScan = collectRuleSources(missing, missingConfig, { useCache: false });
  assert.ok(
    missingScan.errors.some((message) => message.includes('target 源未匹配到任何文档：公共规则')),
  );

  const invalid = makeRoot(t);
  write(
    invalid,
    'uilo.config.json',
    JSON.stringify({
      rules: {
        always: [],
        sources: [
          { name: '公共规则', glob: 'docs/agents/**/*.md' },
          { name: '非法', custom: 'yes', glob: 'docs/agents.custom/**/*.md' },
          { name: '冲突', custom: true, inline: true, glob: 'docs/agents.custom/**/*.md' },
        ],
      },
    }),
  );
  const invalidConfig = readRulesConfig(invalid);
  assert.match(invalidConfig.error, /custom 必须是布尔值或/);
  assert.match(invalidConfig.error, /custom 不能与 inline 同时使用/);
});

test('target 不能是 custom 或 inline 源，文档 ID/描述/唯一性必须与 target 对应', (t) => {
  const root = makeRoot(t);
  seedBase(root);
  write(
    root,
    'docs/agents.custom/core/x.md',
    front({ name: 'rule-x-custom', description: '项目差异：规则 X' }),
  );
  write(
    root,
    'docs/agents.custom/core/a.md',
    front({ name: 'rule-a-custom', description: '项目差异：错误描述' }),
  );
  write(
    root,
    'docs/agents.custom/core/b.md',
    front({ name: 'rule-b-custom', description: '项目差异：规则 B' }),
  );
  writeConfig(root, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      { name: '项目定制', custom: true, glob: 'docs/agents.custom/**/*.md' },
    ],
  });
  const scan = collectRuleSources(root, readRulesConfig(root), { useCache: false });
  assert.ok(
    scan.errors.some((message) => message.includes('未在 target 分组「公共规则」中找到：core/x')),
  );
  assert.ok(
    scan.errors.some((message) => message.includes('description 必须为「项目差异：规则 A」')),
  );

  const targetCustom = makeRoot(t);
  seedCustom(targetCustom);
  write(
    targetCustom,
    'docs/agents.custom-2/core/a.md',
    front({ name: 'rule-a-custom-2', description: '项目差异：规则 A' }),
  );
  writeConfig(targetCustom, {
    sources: [
      { name: '基础', glob: 'docs/agents/**/*.md' },
      { name: '定制一', custom: true, glob: 'docs/agents.custom/**/*.md' },
      { name: '定制二', custom: { target: '定制一' }, glob: 'docs/agents.custom-2/**/*.md' },
    ],
  });
  const targetCustomScan = collectRuleSources(targetCustom, readRulesConfig(targetCustom), {
    useCache: false,
  });
  assert.ok(
    targetCustomScan.errors.some((message) => message.includes('target 不能是 custom 源：定制一')),
  );

  const targetInline = makeRoot(t);
  seedBase(targetInline);
  writeConfig(targetInline, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      { name: '项目定制', custom: true, glob: 'docs/agents.custom/**/*.md' },
    ],
  });
  writeConfig(targetInline, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md', inline: true },
      { name: '项目定制', custom: true, glob: 'docs/agents.custom/**/*.md' },
    ],
  });
  write(
    targetInline,
    'docs/agents.custom/core/a.md',
    front({ name: 'c', description: '项目差异：规则 A' }),
  );
  const targetInlineScan = collectRuleSources(targetInline, readRulesConfig(targetInline), {
    useCache: false,
  });
  assert.ok(
    targetInlineScan.errors.some((message) =>
      message.includes('target 不能是整组 inline 源：公共规则'),
    ),
  );
});

test('公开规则源仓根目录可独立构建规则文档', (t) => {
  const root = makeRoot(t);
  write(root, 'package.json', JSON.stringify({ name: 'agent-rules' }));
  write(root, 'README.md', '# Agent Rules\n');
  write(root, 'core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(root, 'testing/b.md', front({ name: 'rule-b', description: '规则 B' }));
  const result = runAgents({ root, mode: 'write', workspace: false, validate: false });
  assert.deepEqual(result.failures, []);
  const agents = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.match(agents, /### 公共规则/);
  assert.match(agents, /- `rule-a` — 规则 A — `core\/a`/);
  assert.match(agents, /- `rule-b` — 规则 B — `testing\/b`/);
});

test('同一 target+ID 只允许一份定制，target 文档不得引用定制层路径', (t) => {
  const root = makeRoot(t);
  write(
    root,
    'docs/agents/core/a.md',
    front({ name: 'rule-a', description: '规则 A' }, '# A\n\n见 docs/agents.custom/core/a.md\n'),
  );
  write(
    root,
    'docs/agents.custom/core/a.md',
    front({ name: 'c1', description: '项目差异：规则 A' }),
  );
  write(
    root,
    'docs/agents.custom-2/core/a.md',
    front({ name: 'c2', description: '项目差异：规则 A' }),
  );
  writeConfig(root, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      { name: '项目定制', custom: true, glob: 'docs/agents.custom/**/*.md' },
      { name: '项目定制二', custom: true, glob: 'docs/agents.custom-2/**/*.md' },
    ],
  });
  const scan = collectRuleSources(root, readRulesConfig(root), { useCache: false });
  assert.ok(scan.errors.some((message) => message.includes('存在多个项目定制文档')));
  assert.ok(scan.errors.some((message) => message.includes('target 规则文件不得引用项目定制文档')));
});
