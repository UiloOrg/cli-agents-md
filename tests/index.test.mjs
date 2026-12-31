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
const CORE_RULE = 'core/document-system';
const RELEASE_RULE = 'release/发布规则';
const CONFIG_FILE = 'uilo.config.json';

const front = ({ name, description }) => `---\nname: ${name}\ndescription: ${description}\n---\n\n`;

const rule = (fields, body = '# 规则\n') => front(fields) + body;

const write = (root, rel, content) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const makeRunner = (root) => (args) =>
  spawnSync(process.execPath, [cli, ...args, '--root', root], {
    encoding: 'utf8',
  });

const makeProject = () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-'));
  write(
    root,
    'AGENTS.md',
    '# 项目规则\n\nGitHub 远端操作现取 `TOK=$(security find-generic-password -s uilo-github-mcp -w)`。\n',
  );
  write(
    root,
    'docs/agents/core/document-system.md',
    rule({ name: '"rule-core"', description: '"开始需求时读取"' }, '# 文档体系\n\n先读规则。\n'),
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
      JSON.stringify({ rules: { always: [], outputs: ['CLAUDE.md'] } }),
    );
    const config = readRulesConfig(root);
    assert.equal(config.error, null);
    assert.deepEqual(config.outputs, ['CLAUDE.md']);

    write(
      root,
      'uilo.config.json',
      JSON.stringify({ rules: { always: [], outputs: ['OTHER.md'] } }),
    );
    assert.match(readRulesConfig(root).error, /outputs 只支持/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('readRulesConfig 默认 limit 为 16384 并校验正整数配置', () => {
  const root = makeProject();
  try {
    assert.equal(readRulesConfig(root).limit, 16384);

    write(root, CONFIG_FILE, JSON.stringify({ rules: { always: [], limit: 24 * 1024 } }));
    const custom = readRulesConfig(root);
    assert.equal(custom.error, null);
    assert.equal(custom.limit, 24 * 1024);

    for (const limit of [0, -1, 1.5, '16384', null, true]) {
      write(root, CONFIG_FILE, JSON.stringify({ rules: { always: [], limit } }));
      assert.match(
        readRulesConfig(root).error,
        /rules\.limit 必须是正整数（字节）/,
        `expected invalid limit: ${String(limit)}`,
      );
    }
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
      [CORE_RULE, '项目规则', RELEASE_RULE].sort(),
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
      '---\nname: Bad Name\ndescription: "测试"\n---\n\n# 坏规则\n',
    );
    write(
      root,
      'docs/agents/core/中文规则.md',
      '---\nname: 中文规则名\ndescription: "合法本地化名称"\n---\n\n# 中文规则\n',
    );
    write(
      root,
      'docs/agents/core/重复.md',
      '---\nname: rule-core\ndescription: "重复"\n---\n\n# 重复\n',
    );
    write(root, 'docs/agents/core/无头.md', '# 无头\n');
    write(root, CONFIG_FILE, JSON.stringify({ rules: { always: ['missing/规则'] } }));
    const { errors } = validateRules(root);
    assert.ok(errors.some((error) => error.includes('name 必须是')));
    assert.ok(!errors.some((error) => error.includes('中文规则.md')));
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
    write(root, CONFIG_FILE, JSON.stringify({ rules: { always: [RELEASE_RULE] } }));
    const { rules } = collectRules(root, {
      stateDir: path.join(root, '.state'),
      useCache: false,
    });
    const agents = composeAgents(root, rules, { always: ['release/发布规则'] });
    assert.match(agents, /^> 生成物：/);
    assert.doesNotMatch(agents, /RULES-INDEX/);
    assert.doesNotMatch(agents, /rules:plan|rules:mark|rules:ensure/);
    assert.match(agents, /# 必读门禁（强制，先于一切操作）/);
    assert.match(agents, /违反视为任务未完成/);
    assert.match(agents, /`[^`]*docs\/agents\/release\/发布规则\.md` — 启动必读全文。/);
    assert.doesNotMatch(agents, /core\/document-system\.md` — 启动必读全文/);
    assert.ok(agents.indexOf('# 必读门禁') < agents.indexOf('## 按需索引'));
    assert.match(agents, /### 公共规则[\s\S]*- `[^`]+` — 开始需求时读取 — `core\/document-system`/);
    assert.match(agents, /### 项目规则[\s\S]*- `[^`]+` — 项目特定规则 — `项目规则`/);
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
    const agents = composeAgents(root, rules, { always: [RELEASE_RULE] });
    assert.match(agents, /^> 生成物：/);
    assert.match(agents, /# 必读门禁（强制，先于一切操作）/);
    assert.match(agents, /`[^`]*docs\/agents\/release\/发布规则\.md` — 启动必读全文。/);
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
    fs.appendFileSync(path.join(root, 'docs/agents/core/document-system.md'), '\n更新\n');
    const third = collectRules(root, { stateDir });
    assert.equal(third.stats.parsedFiles, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('CLI：build 与 check --only 读写分离', () => {
  const root = makeProject();
  write(
    root,
    'docs/agents/engineering/function-split.md',
    rule({ name: '"rule-split"', description: '"拆分函数时读取"' }, '# 函数拆分规范\n'),
  );
  const run = makeRunner(root);
  try {
    assert.equal(run(['check', '--only', 'rules']).status, 0);
    assert.equal(run(['build']).status, 0);
    assert.equal(run(['check', '--only', 'agents']).status, 0);

    fs.appendFileSync(path.join(root, 'AGENTS.md'), '\n人工改动\n');
    const stale = run(['check', '--only', 'agents']);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /output differs from rule sources/);
    assert.equal(run(['build']).status, 0);
    assert.equal(run(['check', '--only', 'agents']).status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('CLI：最小引导 AGENTS.md 通过 agents 校验', () => {
  const root = makeProject();
  const run = makeRunner(root);
  try {
    write(
      root,
      'AGENTS.md',
      '# 必读\n\n必须先完整阅读 [BOOTSTRAP.md](./BOOTSTRAP.md)，按其中流程完成子仓库同步与规则构建后再开始工作。\n\n> 本文件是受版本控制的初始化引导。运行 `uilo-agents-md build` 后会被完整规则覆盖；生成结果不提交，禁止手改。\n',
    );
    assert.equal(run(['check', '--only', 'agents']).status, 0);
    write(root, 'AGENTS.md', '# 其它\n');
    assert.equal(run(['check', '--only', 'agents']).status, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
