import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { defaultRules } from '@uilo/config/rules';

import {
  buildRuleDocuments,
  collectRuleSources,
  collectRules,
  composeAgents,
  readRulesConfig,
  validateRules,
} from '../src/index.mjs';

const makeRoot = (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-sources-')));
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
  write(
    root,
    'uilo.config.json',
    JSON.stringify({
      rules: {
        always: [],
        ...rules,
      },
    }),
  );
};

const writeBase = (root) => {
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(root, 'docs/agents/core/b.md', front({ name: 'rule-b', description: '规则 B' }));
  write(root, 'docs/agents/README.md', '# 不应被索引\n');
  write(root, 'docs/agents/AGENTS.md', '# 不应被索引\n');
  write(root, 'docs/agents.project/p.md', front({ name: 'rule-p', description: '项目规则' }));
  write(root, 'AGENTS.project.md', '# 项目说明\n\n项目差异内容。\n');
  write(root, 'docs/agents.local/l.md', front({ name: 'rule-l', description: '本地规则' }));
  write(root, 'AGENTS.local.md', '# 本地说明\n\n本机内容。\n');
  write(root, 'skills/uilo-kit/SKILL.md', front({ name: 'uilo-kit', description: '使用 kit' }));
};

test('默认 sources 扫描公共/项目/本地规则并内联项目/本地说明', (t) => {
  const root = makeRoot(t);
  writeBase(root);
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  assert.deepEqual(
    config.sources.map((source) => [source.name, source.inline]),
    [
      ['项目说明', true],
      ['公共规则', ['core/task-execution', 'core/knowledge-capture']],
      ['项目定制', false],
      ['私有规则', false],
      ['项目规则', false],
      ['项目规则定制', false],
      ['本地说明', true],
      ['本地规则', false],
      ['项目参考', false],
      ['操作手册', false],
      ['项目记录', false],
      ['本地参考', false],
      ['本地手册', false],
      ['本地记录', false],
      ['归档', false],
    ],
  );
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.entries.map((entry) => entry.id),
    ['core/a', 'core/b', 'p', 'l'],
  );
  assert.equal(scan.inlineBlocks.length, 2);
  assert.match(scan.inlineBlocks[0].files[0].content, /项目差异内容/);
  assert.match(scan.inlineBlocks[1].files[0].content, /本机内容/);

  const agents = composeAgents(root, scan.entries, config);
  assert.match(agents, /^> 生成物：/);
  assert.match(agents, /项目差异内容[\s\S]*本机内容/);
  assert.match(agents, /## 按需索引/);
  assert.match(agents, /### 公共规则/);
  assert.match(agents, /### 项目规则/);
  assert.match(agents, /### 本地规则/);
  assert.match(agents, /- `rule-a` — 规则 A — `core\/a`/);
  assert.doesNotMatch(agents, /README|不应被索引/);
});

test('显式 sources 支持 glob 数组、desc、排除、绝对 glob 与通配符 ID', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(root, 'docs/agents/core/b.md', front({ name: 'rule-b', description: '规则 B' }));
  write(root, 'skills/uilo-kit/SKILL.md', front({ name: 'uilo-kit', description: '使用 kit' }));
  write(root, 'skills/old/SKILL.md', front({ name: 'old', description: '旧 Skill' }));
  writeConfig(root, {
    sources: [
      {
        name: '公共规则',
        desc: '读取规则全文。',
        glob: [`${root}/docs/agents/*/*.md`],
        exclude: ['docs/agents/core/b.md'],
      },
      {
        name: '项目 Skill',
        desc: '读取基准目录下 `<id>/SKILL.md`。',
        glob: ['skills/*/SKILL.md'],
        exclude: ['skills/old/**'],
      },
    ],
  });
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.groups.map((group) => [group.name, group.baseDir, group.entries.map((e) => e.id)]),
    [
      ['公共规则', path.join(root, 'docs/agents'), ['core/a']],
      ['项目 Skill', path.join(root, 'skills'), ['uilo-kit']],
    ],
  );
  const agents = composeAgents(root, scan.entries, config);
  assert.match(agents, /### 公共规则\n\n读取规则全文。\n\n> 基准目录：`/);
  assert.match(agents, /- `rule-a` — 规则 A — `core\/a`/);
  assert.doesNotMatch(agents, /core\/b/);
  assert.match(agents, /### 项目 Skill\n\n读取基准目录下 `<id>\/SKILL\.md`。/);
  assert.match(agents, /- `uilo-kit` — 使用 kit/);
  assert.doesNotMatch(agents, /入口：/);
  assert.doesNotMatch(agents, /skills\/uilo-kit\/SKILL\.md/);
});

test('inline 源直接内联、不进索引，且优先于索引源', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(root, 'AGENTS.project.md', '# 项目说明\n\n项目原文。\n');
  writeConfig(root, {
    sources: [
      { name: '项目说明', glob: 'AGENTS.project.md', inline: true },
      { name: '公共规则', glob: 'docs/agents/*/*.md' },
      { name: '常驻规则', glob: 'docs/agents/core/a.md', inline: true },
    ],
  });
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.equal(scan.groups.length, 0);
  assert.equal(scan.inlineBlocks.length, 2);
  assert.match(composeAgents(root, scan.entries, config), /项目原文[\s\S]*规则 A/);
  assert.doesNotMatch(composeAgents(root, scan.entries, config), /## 按需索引/);
});

test('sources.inline 选择器数组只内联选中文档并保留其余索引', (t) => {
  const root = makeRoot(t);
  write(
    root,
    'docs/agents/core/a.md',
    front({ name: 'rule-a', description: '规则 A' }, '# A\n\n正文 A\n'),
  );
  write(
    root,
    'docs/agents/core/b.md',
    front({ name: 'rule-b', description: '规则 B' }, '# B\n\n正文 B\n'),
  );
  write(root, 'docs/agents/core/other.md', front({ name: 'rule-other', description: '保留索引' }));
  write(
    root,
    'docs/agents/security/baseline.md',
    front({ name: 'security-baseline', description: '安全基线' }, '# 安全基线\n\n正文基线\n'),
  );
  write(root, 'docs/agents/testing/t.md', front({ name: 'rule-test', description: '测试规则' }));
  writeConfig(root, {
    sources: [
      {
        name: '公共规则',
        glob: 'docs/agents/*/*.md',
        inline: [
          'security/baseline',
          'docs/agents/core/a.md',
          `${root}/docs/agents/core/b.md`,
          'docs/agents/testing/*.md',
        ],
      },
    ],
  });
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.equal(scan.inlineBlocks.length, 1);
  assert.deepEqual(
    scan.inlineBlocks[0].files.map((file) => file.path),
    [
      'docs/agents/core/a.md',
      'docs/agents/core/b.md',
      'docs/agents/security/baseline.md',
      'docs/agents/testing/t.md',
    ],
  );
  assert.match(scan.inlineBlocks[0].files[0].content, /正文 A/);
  assert.doesNotMatch(scan.inlineBlocks[0].files[0].content, /---\nname:/);
  assert.deepEqual(
    scan.groups.map((group) => group.entries.map((entry) => entry.id)),
    [['core/other']],
  );
  const agents = composeAgents(root, scan.entries, config);
  assert.match(agents, /正文 A[\s\S]*正文 B[\s\S]*正文基线[\s\S]*## 按需索引/);
  assert.match(agents, /- `[^`]+` — 保留索引 — `core\/other`/);
  assert.doesNotMatch(agents, /- `[^`]+` — [^\n]*`security\/安全基线`/);
  assert.doesNotMatch(agents, /- `rule-a` —/);
});

test('sources.inline 选择器校验未匹配、空数组与 always 冲突', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  writeConfig(root, {
    always: ['core/a'],
    sources: [{ name: '公共规则', glob: 'docs/agents/*/*.md', inline: ['core/a'] }],
  });
  const conflict = collectRuleSources(root, readRulesConfig(root), { useCache: false });
  assert.ok(conflict.errors.some((message) => message.includes('选中文档已被 inline 内联')));

  const missingRoot = makeRoot(t);
  write(missingRoot, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  writeConfig(missingRoot, {
    sources: [{ name: '公共规则', glob: 'docs/agents/*/*.md', inline: ['missing/规则'] }],
  });
  const missing = collectRuleSources(missingRoot, readRulesConfig(missingRoot), {
    useCache: false,
  });
  assert.ok(missing.errors.some((message) => message.includes('未匹配任何文档：missing/规则')));

  const emptyRoot = makeRoot(t);
  writeConfig(emptyRoot, {
    sources: [{ name: '公共规则', glob: 'docs/agents/*/*.md', inline: [] }],
  });
  assert.match(readRulesConfig(emptyRoot).error, /inline 必须是布尔值或非空选择器字符串数组/);
});

test('always 支持路径与重复 ID，输出绝对路径并排除索引', (t) => {
  const root = makeRoot(t);
  write(root, 'one/dup.md', front({ name: 'dup-one', description: '重复一' }));
  write(root, 'two/dup.md', front({ name: 'dup-two', description: '重复二' }));
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  writeConfig(root, {
    always: ['dup', 'docs/agents/core/a.md', `${root}/one/dup.md`],
    sources: [
      { name: '第一组', glob: 'one/*.md' },
      { name: '公共规则', glob: 'docs/agents/*/*.md' },
      { name: '第二组', glob: 'two/*.md' },
    ],
  });
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.alwaysEntries.map((entry) => entry.path),
    ['one/dup.md', 'two/dup.md', 'docs/agents/core/a.md'],
  );
  const agents = composeAgents(root, scan.entries, config);
  assert.match(agents, /先输出必读清单（`dup`、`core\/a`）/);
  assert.ok(agents.includes(`- \`${path.join(root, 'one/dup.md')}\` — 启动必读全文。`));
  assert.ok(agents.includes(`- \`${path.join(root, 'two/dup.md')}\` — 启动必读全文。`));
  assert.ok(agents.includes(`- \`${path.join(root, 'docs/agents/core/a.md')}\` — 启动必读全文。`));
  assert.doesNotMatch(agents, /- `dup` —/);
  assert.doesNotMatch(agents, /- `rule-a` —/);
});

test('sources 与 always 的校验错误覆盖重名、重路径、越界、未匹配与移除字段', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'same', description: 'A' }));
  write(root, 'docs/agents/core/b.md', front({ name: 'same', description: 'B' }));
  writeConfig(root, {
    always: [`${path.dirname(root)}/outside.md`],
    sources: [
      { name: '公共规则', glob: 'docs/agents/*/*.md' },
      { name: '缺失文档', glob: 'missing/*.md' },
      { name: '重复文档', glob: 'docs/agents/core/*.md' },
    ],
  });
  const { errors } = validateRules(root);
  assert.ok(errors.some((message) => message.includes('name 重复（same')));
  assert.ok(errors.some((message) => message.includes('路径越出仓库根目录')));
  assert.ok(errors.some((message) => message.includes('未匹配到任何文档')));
  assert.ok(errors.some((message) => message.includes('重复命中')));
  const other = makeRoot(t);
  writeConfig(other, { sources: [{ name: '非法', glob: 'exact.md' }] });
  assert.ok(
    validateRules(other).errors.some((message) =>
      message.includes('非 inline 源的 glob 必须包含通配符'),
    ),
  );
});

test('多个 glob 必须共享基准目录，inline 与 always 不能命中同一文档', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(root, 'one/a.md', front({ name: 'rule-one', description: '规则一' }));
  write(root, 'two/b.md', front({ name: 'rule-two', description: '规则二' }));
  write(root, 'AGENTS.project.md', '# 项目说明\n');
  writeConfig(root, {
    always: ['docs/agents/core/a.md'],
    sources: [
      { name: '混合', glob: ['one/**/*.md', 'two/**/*.md'] },
      { name: '项目说明', glob: 'AGENTS.project.md', inline: true },
      { name: '常驻', glob: 'docs/agents/core/a.md', inline: true },
    ],
  });
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.ok(scan.errors.some((message) => message.includes('共享同一基准目录')));
  assert.ok(scan.errors.some((message) => message.includes('已被 inline 内联')));
});

test('build 预检 sources 错误不写盘，成功时原子构建全部 outputs', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  writeConfig(root, {
    outputs: ['AGENTS.md', 'CLAUDE.md'],
    always: ['core/a'],
    sources: [{ name: '公共规则', glob: 'docs/agents/*/*.md' }],
  });
  const config = readRulesConfig(root);
  const changes = buildRuleDocuments(root, [], config);
  assert.deepEqual(changes.map((item) => item.path).sort(), ['AGENTS.md', 'CLAUDE.md']);
  const agents = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), agents);
  assert.equal(collectRules(root, { useCache: false }).rules[0].id, 'core/a');

  writeConfig(root, { sources: [{ name: '缺失', glob: 'missing/*.md' }] });
  assert.throws(() => buildRuleDocuments(root, [], readRulesConfig(root)), /未匹配到任何文档/);
});

test('validateRules 检查缺失 frontmatter 与体积上限', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/no-head.md', '# 无头\n');
  write(root, 'AGENTS.project.md', `# 项目\n\n${'x'.repeat(17000)}\n`);
  writeConfig(root, {
    sources: [
      { name: '项目说明', glob: 'AGENTS.project.md', inline: true },
      { name: '公共规则', glob: 'docs/agents/*/*.md' },
    ],
  });
  const { errors } = validateRules(root);
  assert.ok(errors.some((message) => message.includes('缺少 frontmatter')));
  assert.ok(errors.some((message) => message.includes('超过 16384 字节')));

  writeConfig(root, {
    limit: 20000,
    sources: [
      { name: '项目说明', glob: 'AGENTS.project.md', inline: true },
      { name: '公共规则', glob: 'docs/agents/*/*.md' },
    ],
  });
  const raised = validateRules(root).errors;
  assert.ok(!raised.some((message) => message.includes('超过 20000 字节')));

  writeConfig(root, {
    limit: 100,
    sources: [
      { name: '项目说明', glob: 'AGENTS.project.md', inline: true },
      { name: '公共规则', glob: 'docs/agents/*/*.md' },
    ],
  });
  const lowered = validateRules(root).errors;
  assert.ok(lowered.some((message) => message.includes('超过 100 字节')));
});

test('config 导出的 defaultRules 可直接作为规则配置基线', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  const scan = collectRuleSources(root, defaultRules, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.entries.map((entry) => entry.id),
    ['core/a'],
  );
  assert.equal(scan.inlineBlocks.length, 0);
});

test('defaultRules 默认内联 core 常驻规则并自动排除索引，定制差异同步内联', (t) => {
  const root = makeRoot(t);
  write(root, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  write(
    root,
    'docs/agents/core/task-execution.md',
    front(
      { name: 'core-task-execution', description: '执行多步任务时使用。' },
      '# 任务执行\n\n持续执行。\n',
    ),
  );
  write(
    root,
    'docs/agents/core/knowledge-capture.md',
    front(
      { name: 'core-knowledge-capture', description: '任务沉淀时使用。' },
      '# 知识沉淀\n\n先归类。\n',
    ),
  );
  write(
    root,
    'docs/agents.custom/core/task-execution.md',
    front(
      { name: 'core-task-execution-custom', description: '项目差异：执行多步任务时使用。' },
      '# 任务执行（项目）\n\n项目差异内容。\n',
    ),
  );
  const scan = collectRuleSources(root, defaultRules, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.equal(scan.inlineBlocks.length, 1);
  assert.deepEqual(
    scan.inlineBlocks[0].files.map((file) => file.path),
    [
      'docs/agents/core/knowledge-capture.md',
      'docs/agents/core/task-execution.md',
      'docs/agents.custom/core/task-execution.md',
    ],
  );
  assert.match(scan.inlineBlocks[0].files[2].content, /项目差异内容/);
  assert.deepEqual(
    scan.entries.map((entry) => entry.id),
    ['core/a'],
  );
  assert.deepEqual(scan.customBindings, []);
  const agents = composeAgents(root, scan.entries, readRulesConfig(root));
  assert.match(agents, /项目差异内容/);
  assert.match(agents, /先归类/);
  assert.doesNotMatch(agents, /core\/任务执行|core\/知识沉淀/);
});

test('optional 源 inline 选择器未命中跳过，非 optional 源未命中报错', (t) => {
  const optionalRoot = makeRoot(t);
  write(optionalRoot, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  writeConfig(optionalRoot, {
    sources: [
      {
        name: '公共规则',
        glob: 'docs/agents/**/*.md',
        inline: ['core/missing'],
        optional: true,
      },
    ],
  });
  assert.deepEqual(
    collectRuleSources(optionalRoot, readRulesConfig(optionalRoot), { useCache: false }).errors,
    [],
  );
  const requiredRoot = makeRoot(t);
  write(requiredRoot, 'docs/agents/core/a.md', front({ name: 'rule-a', description: '规则 A' }));
  writeConfig(requiredRoot, {
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md', inline: ['core/missing'] }],
  });
  assert.ok(
    collectRuleSources(requiredRoot, readRulesConfig(requiredRoot), {
      useCache: false,
    }).errors.some((message) => message.includes('未匹配任何文档：core/missing')),
  );
});

test('custom target 可含 inline 选择器，同 ID 定制自动同步内联且 custom 自身禁止 inline', (t) => {
  const root = makeRoot(t);
  write(
    root,
    'docs/agents/core/a.md',
    front({ name: 'rule-a', description: '规则 A' }, '# A\n公开正文\n'),
  );
  write(
    root,
    'docs/agents/core/b.md',
    front({ name: 'rule-b', description: '规则 B' }, '# B\n保留正文\n'),
  );
  write(
    root,
    'docs/agents.custom/core/a.md',
    front({ name: 'rule-a-custom', description: '项目差异：规则 A' }, '# A 定制\n定制正文\n'),
  );
  writeConfig(root, {
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md', inline: ['core/a'] },
      { name: '项目定制', custom: true, glob: 'docs/agents.custom/**/*.md' },
    ],
  });
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.equal(scan.inlineBlocks.length, 1);
  assert.deepEqual(
    scan.inlineBlocks[0].files.map((file) => file.path),
    ['docs/agents/core/a.md', 'docs/agents.custom/core/a.md'],
  );
  assert.deepEqual(
    scan.entries.map((entry) => entry.id),
    ['core/b'],
  );
  assert.deepEqual(scan.customBindings, []);
  const agents = composeAgents(root, scan.entries, config);
  assert.match(agents, /公开正文[\s\S]*定制正文/);
  assert.doesNotMatch(agents, /core\/a/);
});

test('custom 自身声明 inline 仍被拒绝', (t) => {
  const root = makeRoot(t);
  writeConfig(root, {
    sources: [{ name: '项目定制', custom: true, inline: true, glob: 'docs/agents.custom/**/*.md' }],
  });
  assert.match(readRulesConfig(root).error, /custom 不能与 inline 同时使用/);
});

test('默认源缺失文件不报错，显式源未匹配报错', (t) => {
  const root = makeRoot(t);
  const defaultConfig = readRulesConfig(root);
  const scan = collectRuleSources(root, defaultConfig, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.equal(scan.entries.length, 0);
  writeConfig(root, { sources: [{ name: '显式', glob: 'missing/*.md' }] });
  assert.ok(collectRuleSources(root, readRulesConfig(root), { useCache: false }).errors.length > 0);
});

test('英文规范路径配中文 name 时默认配置仍按规范 ID 解析', (t) => {
  const root = makeRoot(t);
  write(
    root,
    'docs/agents/core/task-execution.md',
    front({ name: '任务执行', description: '执行多步任务时使用。' }, '# 任务执行\n\n持续执行。\n'),
  );
  write(
    root,
    'docs/agents/core/knowledge-capture.md',
    front({ name: '知识沉淀', description: '任务收尾时使用。' }, '# 知识沉淀\n\n先归类。\n'),
  );
  const config = readRulesConfig(root);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.equal(scan.inlineBlocks.length, 1);
  assert.deepEqual(
    scan.inlineBlocks[0].files.map((file) => file.path),
    ['docs/agents/core/knowledge-capture.md', 'docs/agents/core/task-execution.md'],
  );
  const agents = composeAgents(root, scan.entries, config);
  assert.match(agents, /持续执行/);
  assert.match(agents, /先归类/);
  assert.doesNotMatch(agents, /core\/task-execution/);
});

test('locale selectorAliases 支持 ID 与 glob 别名映射到本地化选择器', (t) => {
  const root = makeRoot(t);
  write(
    root,
    'docs/agents/core/任务执行.md',
    front({ name: '任务执行', description: '执行多步任务时使用。' }, '# 任务执行\n\n持续执行。\n'),
  );
  write(
    root,
    'docs/agents/core/知识沉淀.md',
    front({ name: '知识沉淀', description: '任务收尾时使用。' }, '# 知识沉淀\n\n先归类。\n'),
  );
  write(
    root,
    'docs/agents/core/extra.md',
    front({ name: 'extra', description: '其他规则。' }, '# 其他\n\n其他正文。\n'),
  );
  writeConfig(root, {
    always: ['core/task-execution'],
    selectorAliases: {
      'core/task-execution': ['core/任务执行'],
      'core/knowledge-capture': ['core/知识沉淀'],
      'docs/agents/old/*': ['docs/agents/core/ex*.md'],
    },
    sources: [
      {
        name: '公共规则',
        glob: 'docs/agents/**/*.md',
        inline: ['core/knowledge-capture', 'docs/agents/old/*'],
      },
    ],
  });
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.alwaysEntries.map((entry) => entry.id),
    ['core/任务执行'],
  );
  assert.deepEqual(
    scan.inlineBlocks[0].files.map((file) => file.path),
    ['docs/agents/core/extra.md', 'docs/agents/core/知识沉淀.md'],
  );
});

test('locale pathAliases 支持 always 路径、source exclude 与 index 映射', (t) => {
  const root = makeRoot(t);
  write(
    root,
    'docs/agents/core/任务执行.md',
    front({ name: '任务执行', description: '执行多步任务时使用。' }, '# 任务执行\n\n持续执行。\n'),
  );
  write(root, 'docs/reference/保留.md', front({ name: '保留', description: '参考一' }));
  write(root, 'docs/reference/跳过.md', front({ name: '跳过', description: '参考二' }));
  writeConfig(root, {
    always: ['docs/agents/core/task-execution.md'],
    pathAliases: {
      'docs/agents/core/task-execution.md': 'docs/agents/core/任务执行.md',
      'docs/reference/skip.md': 'docs/reference/跳过.md',
      'docs/reference/index.md': 'docs/参考/index.md',
      'docs/agents/old/*': 'docs/agents/core/*.md',
    },
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      {
        name: '项目参考',
        desc: '核对实现时使用',
        glob: 'docs/reference/**/*.md',
        exclude: ['docs/reference/skip.md'],
        index: 'docs/reference/index.md',
        relatedRules: ['core/任务执行'],
      },
    ],
  });
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  assert.equal(config.sources[1].index, 'docs/参考/index.md');
  const scan = collectRuleSources(root, config, { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.alwaysEntries.map((entry) => entry.id),
    ['core/任务执行'],
  );
  assert.deepEqual(
    scan.auxiliaryEntries.map((entry) => entry.id),
    ['保留'],
  );
});

test('旧中文 ID 与 relatedRules 兼容别名可解析到新英文 ID', (t) => {
  const root = makeRoot(t);
  write(
    root,
    'docs/agents/core/document-system.md',
    front({ name: '文档体系', description: '启动必读。' }, '# 文档体系\n\n正文。\n'),
  );
  write(
    root,
    'docs/reference/当前实现.md',
    '---\nname: ref-current\ndescription: 核对实现时使用\nmetadata:\n  relatedRules: "core/规则体系, core/知识沉淀"\n---\n\n# 当前实现\n',
  );
  write(
    root,
    'docs/agents/core/knowledge-capture.md',
    front({ name: '知识沉淀', description: '任务收尾时使用。' }, '# 知识沉淀\n\n先归类。\n'),
  );
  writeConfig(root, {
    always: ['core/规则体系'],
    sources: [
      { name: '公共规则', glob: 'docs/agents/**/*.md' },
      {
        name: '项目参考',
        desc: '核对实现时使用',
        glob: 'docs/reference/**/*.md',
        index: 'docs/reference/index.md',
      },
    ],
  });
  const scan = collectRuleSources(root, readRulesConfig(root), { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.alwaysEntries.map((entry) => entry.id),
    ['core/document-system'],
  );
  assert.deepEqual(scan.auxiliaryEntries[0].relatedRules, [
    'core/document-system',
    'core/knowledge-capture',
  ]);
});

test('locale selectorAliases 支持一对多展开且非法别名配置报错', (t) => {
  const root = makeRoot(t);
  write(
    root,
    'docs/agents/core/文档体系.md',
    front({ name: '文档体系', description: '启动必读。' }, '# 文档体系\n\n先读。\n'),
  );
  write(
    root,
    'docs/agents/core/文档维护.md',
    front({ name: '文档维护', description: '维护文档时使用。' }, '# 文档维护\n\n后读。\n'),
  );
  writeConfig(root, {
    always: ['core/docs'],
    selectorAliases: { 'core/docs': ['core/文档体系', 'core/文档维护'] },
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }],
  });
  const scan = collectRuleSources(root, readRulesConfig(root), { useCache: false });
  assert.deepEqual(scan.errors, []);
  assert.deepEqual(
    scan.alwaysEntries.map((entry) => entry.id),
    ['core/文档体系', 'core/文档维护'],
  );

  writeConfig(root, {
    selectorAliases: ['bad'],
    sources: [{ name: '公共规则', glob: 'docs/agents/**/*.md' }],
  });
  assert.match(readRulesConfig(root).error, /selectorAliases 必须是键值映射/);
});
