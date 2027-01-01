import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { collectRules, composeAgents, readRulesConfig, validateRules } from '../src/index.mjs';

const cli = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');

const front = ({ name, description }) => `---\nname: ${name}\ndescription: ${description}\n---\n\n`;

const write = (dir, rel, content) => {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const makeProject = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-repo-'));
  for (const [id, description] of [
    ['a', '规则 A'],
    ['b', '规则 B'],
    ['c', '规则 C'],
  ]) {
    write(
      dir,
      `docs/agents/core/${id}.md`,
      front({ name: `"rule-${id}"`, description: `"${description}"` }) + `# 规则 ${id}\n`,
    );
  }
  return dir;
};

const runCli = (root, args) =>
  spawnSync(process.execPath, [cli, ...args, '--root', root], { encoding: 'utf8' });

test('仓库规则校验通过', () => {
  const dir = makeProject();
  try {
    const built = runCli(dir, ['build']);
    assert.equal(built.status, 0, built.stderr || built.stdout);
    const result = runCli(dir, ['check', '--only', 'rules']);
    assert.equal(result.status, 0, result.stderr || result.stdout);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('仓库规则索引校验通过', () => {
  const dir = makeProject();
  try {
    const built = runCli(dir, ['build']);
    assert.equal(built.status, 0, built.stderr || built.stdout);
    const result = runCli(dir, ['check', '--only', 'agents']);
    assert.equal(result.status, 0, result.stderr || result.stdout);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('只读 check 不依赖 ignored 索引产物且不写回', () => {
  const dir = makeProject();
  try {
    write(
      dir,
      'docs/reference/current.md',
      '---\nname: ref-current\ndescription: 核对实现时使用\nmetadata:\n  relatedRules: "core/a"\n---\n\n# 当前实现\n',
    );
    write(
      dir,
      'uilo.config.json',
      `${JSON.stringify(
        {
          rules: {
            always: [],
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
    const built = runCli(dir, ['build']);
    assert.equal(built.status, 0, built.stderr || built.stdout);
    fs.rmSync(path.join(dir, 'docs', 'reference', 'index.md'));

    const result = runCli(dir, ['check', '--only', 'rules,agents']);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(fs.existsSync(path.join(dir, 'docs', 'reference', 'index.md')), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('索引产物只含相对 id 与 description', () => {
  const dir = makeProject();
  try {
    const { rules } = collectRules(dir, {
      stateDir: path.join(dir, '.state'),
      useCache: false,
    });
    assert.equal(rules.length, 3);
    assert.ok(rules.every((item) => !path.isAbsolute(item.path)));
    assert.deepEqual(rules.map((item) => item.id).sort(), ['core/a', 'core/b', 'core/c']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('必读规则在产物顶部生成门禁并列路径', () => {
  const dir = makeProject();
  try {
    write(dir, 'uilo.config.json', JSON.stringify({ rules: { always: ['core/a'] } }));
    const { rules } = collectRules(dir, {
      stateDir: path.join(dir, '.state'),
      useCache: false,
    });
    const config = readRulesConfig(dir);
    const agents = composeAgents(dir, rules, config);
    assert.match(agents, /^> 生成物：/);
    assert.match(agents, /# 必读门禁（强制，先于一切操作）/);
    assert.match(agents, /违反视为任务未完成/);
    assert.ok(
      agents.includes(
        `- \`${path.join(fs.realpathSync(dir), 'docs/agents/core/a.md')}\` — 启动必读全文。`,
      ),
    );
    assert.ok(agents.indexOf('# 必读门禁') < agents.indexOf('## 按需索引'));
    assert.doesNotMatch(agents, /- `core\/a` —/);
    assert.doesNotMatch(agents, /### 必读门禁/);
    assert.doesNotMatch(agents, /## 强制读取/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('always 规则未在当前仓挂载时被跳过且不报错', () => {
  const dir = makeProject();
  try {
    write(dir, 'uilo.config.json', JSON.stringify({ rules: { always: ['core/missing'] } }));
    const { errors } = validateRules(dir, { stateDir: path.join(dir, '.state') });
    assert.deepEqual(errors, []);
    const { rules } = collectRules(dir, {
      stateDir: path.join(dir, '.state'),
      useCache: false,
    });
    const agents = composeAgents(dir, rules, readRulesConfig(dir));
    assert.doesNotMatch(agents, /# 必读门禁/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('未配置 always 时不生成必读门禁', () => {
  const dir = makeProject();
  try {
    write(dir, 'uilo.config.json', JSON.stringify({ rules: { always: [] } }));
    const { rules } = collectRules(dir, {
      stateDir: path.join(dir, '.state'),
      useCache: false,
    });
    const agents = composeAgents(dir, rules, readRulesConfig(dir));
    assert.doesNotMatch(agents, /# 必读门禁/);
    assert.match(agents, /## 按需索引/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('缓存只解析变化文件', () => {
  const dir = makeProject();
  const stateDir = path.join(dir, '.state');
  try {
    const first = collectRules(dir, { stateDir });
    assert.equal(first.stats.parsedFiles, 3);
    const second = collectRules(dir, { stateDir });
    assert.equal(second.stats.parsedFiles, 0);
    fs.appendFileSync(path.join(dir, 'docs/agents/core/b.md'), '\n变更\n');
    const third = collectRules(dir, { stateDir });
    assert.equal(third.stats.parsedFiles, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('inline source 内联正文、剥离 frontmatter 并排除索引', () => {
  const dir = makeProject();
  try {
    write(
      dir,
      'docs/agents.project/常驻.md',
      front({ name: '"rule-doc"', description: '"常驻说明"' }) + '# 常驻\n\n常驻正文。\n',
    );
    write(
      dir,
      'uilo.config.json',
      JSON.stringify({
        rules: {
          always: [],
          sources: [
            { name: '常驻规则', glob: 'docs/agents.project/*.md', inline: true },
            { name: '公共规则', glob: 'docs/agents/*/*.md' },
          ],
        },
      }),
    );
    const config = readRulesConfig(dir);
    const agents = composeAgents(dir, [], config);
    assert.match(agents, /# 常驻\n\n> 文档 `rule-doc` — 常驻说明/);
    assert.doesNotMatch(agents, /---\nname:/);
    assert.match(agents, /常驻正文。/);
    assert.doesNotMatch(agents, /- `常驻` —/);
    assert.match(agents, /### 公共规则/);
    assert.doesNotMatch(agents, /### 常驻规则/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('AGENTS.md 正文超过 16KB 时报错', () => {
  const dir = makeProject();
  try {
    write(dir, 'AGENTS.project.md', `# 项目\n\n${'x'.repeat(17000)}\n`);
    const { errors } = validateRules(dir, { stateDir: path.join(dir, '.state') });
    assert.ok(errors.some((error) => error.includes('超过 16384 字节')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('rules.limit 可调整正文上限', () => {
  const dir = makeProject();
  try {
    write(dir, 'AGENTS.project.md', `# 项目\n\n${'x'.repeat(17000)}\n`);
    write(dir, 'uilo.config.json', JSON.stringify({ rules: { always: [], limit: 20000 } }));
    assert.ok(
      !validateRules(dir, { stateDir: path.join(dir, '.state') }).errors.some((error) =>
        error.includes('超过 20000 字节'),
      ),
    );
    write(dir, 'uilo.config.json', JSON.stringify({ rules: { always: [], limit: 100 } }));
    assert.ok(
      validateRules(dir, { stateDir: path.join(dir, '.state') }).errors.some((error) =>
        error.includes('超过 100 字节'),
      ),
    );
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
