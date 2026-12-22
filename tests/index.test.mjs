import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  collectRules,
  composeAgents,
  parseFrontmatter,
  readRulesConfig,
  validateRules,
} from '../src/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'src', 'cli.mjs');
const CORE_RULE = 'core/规则体系';
const RELEASE_RULE = 'release/发布规则';
const PROJECT_RULE = 'project/项目规则';
const CONFIG_FILE = 'rules.config.json';

const front = ({ name, description }) => `---\nname: ${name}\ndescription: ${description}\n---\n\n`;

const rule = (fields, body = '# 规则\n') => front(fields) + body;

const write = (root, rel, content) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const makeRunner = (root, state) => (args) =>
  spawnSync(process.execPath, [cli, ...args, '--root', root, '--state', state], {
    encoding: 'utf8',
  });

const makeProject = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-rules-'));
  write(root, 'AGENTS.md', '# 项目规则\n');
  write(
    root,
    'docs/agents/core/规则体系.md',
    rule({ name: '"rule-core"', description: '"开始需求时读取"' }, '# 规则体系\n\n先读规则。\n'),
  );
  write(
    root,
    'docs/agents/release/发布规则.md',
    rule({ name: '"rule-release"', description: '"发布时读取"' }, '# 发布规则\n\n发布前跑门禁。\n'),
  );
  write(
    root,
    'docs/agents.project/项目规则.md',
    rule({ name: '"rule-project"', description: '"项目特定规则"' }, '# 项目规则\n'),
  );
  return root;
};

test('parseFrontmatter 只解析 Skill 字段', () => {
  const parsed = parseFrontmatter('---\nname: demo\ndescription: "何时使用"\n---\n\n# 标题\n');
  assert.equal(parsed.meta.name, 'demo');
  assert.equal(parsed.meta.description, '何时使用');
  assert.equal(parsed.body.trim(), '# 标题');
});

test('readRulesConfig 默认 outputs 为 AGENTS.md 并校验 outputs', () => {
  const root = makeProject();
  try {
    assert.deepEqual(readRulesConfig(root).outputs, ['AGENTS.md']);
    write(
      root,
      'uilo.config.json',
      JSON.stringify({ rules: { always: [], resident: [], outputs: ['CLAUDE.md'] } }),
    );
    const config = readRulesConfig(root);
    assert.equal(config.error, null);
    assert.deepEqual(config.outputs, ['CLAUDE.md']);

    write(
      root,
      'uilo.config.json',
      JSON.stringify({ rules: { always: [], resident: [], outputs: ['OTHER.md'] } }),
    );
    assert.match(readRulesConfig(root).error, /outputs 只支持/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('collectRules 扫描三层并排除 README/AGENTS', () => {
  const root = makeProject();
  try {
    write(root, 'docs/agents/core/README.md', '# 不应被扫描\n');
    write(root, 'docs/agents/core/AGENTS.md', '# 不应被扫描\n');
    const { rules } = collectRules(root, {
      stateDir: path.join(root, '.state'),
      useCache: false,
    });
    assert.deepEqual(
      rules.map((item) => item.id).sort(),
      [CORE_RULE, PROJECT_RULE, RELEASE_RULE].sort(),
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('validateRules 发现缺失、非法 name、重复；未挂载的 always 跳过', () => {
  const root = makeProject();
  try {
    write(
      root,
      'docs/agents/core/坏规则.md',
      '---\nname: Bad_Name\ndescription: "测试"\n---\n\n# 坏规则\n',
    );
    write(
      root,
      'docs/agents/core/重复.md',
      '---\nname: rule-core\ndescription: "重复"\n---\n\n# 重复\n',
    );
    write(root, 'docs/agents/core/无头.md', '# 无头\n');
    write(root, CONFIG_FILE, JSON.stringify({ always: ['missing/规则'] }));
    const { errors } = validateRules(root, { stateDir: path.join(root, '.state') });
    assert.ok(errors.some((error) => error.includes('name 必须是小写 kebab-case')));
    assert.ok(errors.some((error) => error.includes('name 重复')));
    assert.ok(errors.some((error) => error.includes('缺少 frontmatter')));
    assert.ok(!errors.some((error) => error.includes('always 规则不存在')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('索引含必读门禁与分组按需', () => {
  const root = makeProject();
  try {
    write(root, CONFIG_FILE, JSON.stringify({ always: [RELEASE_RULE] }));
    const { rules } = collectRules(root, {
      stateDir: path.join(root, '.state'),
      useCache: false,
    });
    const agents = composeAgents(root, rules, { always: ['release/发布规则'], resident: [] });
    assert.match(agents, /^> 生成物：/);
    assert.doesNotMatch(agents, /RULES-INDEX/);
    assert.doesNotMatch(agents, /rules:plan|rules:mark|rules:ensure/);
    assert.match(agents, /# 必读门禁（强制，先于一切操作）/);
    assert.match(agents, /违反视为任务未完成/);
    assert.match(agents, /> 基准目录：`[^`]+`/);
    assert.match(agents, /`docs\/agents\/release\/发布规则\.md` — 启动必读全文。/);
    assert.doesNotMatch(agents, /core\/规则体系\.md` — 启动必读全文/);
    assert.ok(agents.indexOf('# 必读门禁') < agents.indexOf('## 规则索引'));
    assert.match(agents, /### 公共规则[\s\S]*- `core\/规则体系` — 开始需求时读取/);
    assert.match(agents, /### 项目规则[\s\S]*- `项目规则` — 项目特定规则/);
    assert.doesNotMatch(agents, /### 公共规则[\s\S]*release\/发布规则/);
    assert.doesNotMatch(agents, /### 按需/);
    assert.doesNotMatch(agents, /### 必读/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('必读规则只在门禁列出，不再进入按需', () => {
  const root = makeProject();
  try {
    const { rules } = collectRules(root, {
      stateDir: path.join(root, '.state'),
      useCache: false,
    });
    const agents = composeAgents(root, rules, { always: [RELEASE_RULE], resident: [] });
    assert.match(agents, /^> 生成物：/);
    assert.match(agents, /# 必读门禁（强制，先于一切操作）/);
    assert.match(agents, /`docs\/agents\/release\/发布规则\.md` — 启动必读全文。/);
    assert.doesNotMatch(agents, /### 必读/);
    assert.doesNotMatch(agents, /## 强制读取/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('缓存只解析变化文件', () => {
  const root = makeProject();
  try {
    const stateDir = path.join(root, '.state');
    const first = collectRules(root, { stateDir });
    assert.equal(first.stats.parsedFiles, 3);
    const second = collectRules(root, { stateDir });
    assert.equal(second.stats.parsedFiles, 0);
    fs.appendFileSync(path.join(root, 'docs/agents/core/规则体系.md'), '\n更新\n');
    const third = collectRules(root, { stateDir });
    assert.equal(third.stats.parsedFiles, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('CLI：validate 与 index --write/--check', () => {
  const root = makeProject();
  write(
    root,
    'docs/agents/core/函数拆分规范.md',
    rule({ name: '"rule-split"', description: '"拆分函数时读取"' }, '# 函数拆分规范\n'),
  );
  const state = path.join(root, '.cli-state');
  const run = makeRunner(root, state);
  try {
    assert.equal(run(['index', '--write']).status, 0);
    assert.equal(run(['validate']).status, 0);
    assert.equal(run(['index', '--check']).status, 0);

    fs.appendFileSync(path.join(root, 'AGENTS.md'), '\n人工改动\n');
    const stale = run(['index', '--check']);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /output differs from rule sources/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
