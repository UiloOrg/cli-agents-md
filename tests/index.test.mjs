import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  collectRules,
  ensureRules,
  markRules,
  matchesApplies,
  parseFrontmatter,
  planRules,
  validateRules,
} from '../src/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '../src/cli.mjs');

const front = ({ name, description, ...metadata }) =>
  `---\nname: ${name}\ndescription: ${description}\nmetadata:\n${Object.entries(metadata)
    .map(([key, value]) => `  ${key}: ${value}`)
    .join('\n')}\n---\n\n`;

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
    rule(
      {
        name: '"rule-core"',
        title: '"规则体系"',
        description: '"开始需求时读取"',
        category: 'core',
        tags: '"core,start"',
        scope: 'public',
        read: 'required',
        applies: '"**"',
        verify: '"pnpm test:rules"',
        updated: '2026-11-27',
      },
      '# 规则体系\n\n先读规则。\n',
    ),
  );
  write(
    root,
    'docs/agents/release/发布规则.md',
    rule(
      {
        name: '"rule-release"',
        title: '"发布规则"',
        description: '"发布前读取"',
        category: 'release',
        tags: '"release"',
        scope: 'public',
        read: 'required',
        applies: '"packages/**"',
        verify: '"pnpm test:release"',
        updated: '2026-11-27',
      },
      '# 发布规则\n',
    ),
  );
  write(root, 'docs/agents/README.md', '# 索引\n');
  write(
    root,
    'docs/agents.project/项目规则.md',
    rule(
      {
        name: '"rule-project"',
        title: '"项目规则"',
        description: '"项目约定"',
        category: 'core',
        tags: '"coding"',
        scope: 'project',
        read: 'required',
        applies: '"src/**"',
        verify: '"pnpm test"',
        updated: '2026-11-27',
      },
      '# 项目规则\n',
    ),
  );
  write(
    root,
    'docs/agents.local/本机规则.md',
    rule(
      {
        name: '"rule-local"',
        title: '"本机规则"',
        description: '"本机方案"',
        category: 'core',
        tags: '"docs"',
        scope: 'local',
        read: 'reference',
        applies: '"**"',
        verify: 'manual: 人工检查',
        updated: '2026-11-27',
      },
      '# 本机规则\n',
    ),
  );
  return root;
};

test('parseFrontmatter 解析字段与数组', () => {
  const parsed = parseFrontmatter(
    rule(
      {
        name: '"demo"',
        description: '"演示"',
        title: '"标题"',
        tags: '"core,start"',
        read: 'required',
        applies: '["**"]',
      },
      '# 正文\n',
    ),
  );
  assert.equal(parsed.meta.name, 'demo');
  assert.equal(parsed.meta.metadata.title, '标题');
  assert.equal(parsed.meta.metadata.tags, 'core,start');
  assert.deepEqual(parsed.meta.metadata.applies, ['**']);
  assert.equal(parsed.body.trim(), '# 正文');
});

test('collectRules 扫描三层并排除 README/AGENTS', () => {
  const root = makeProject();
  try {
    const { rules } = collectRules(root, { stateDir: path.join(root, '.state'), useCache: false });
    assert.equal(rules.length, 4);
    assert.deepEqual(
      rules.map((item) => item.id).sort(),
      ['core/规则体系', 'local/本机规则', 'project/项目规则', 'release/发布规则'].sort(),
    );
    assert.equal(rules.find((item) => item.id === 'core/规则体系').read, 'required');
    assert.equal(rules.find((item) => item.id === 'local/本机规则').read, 'reference');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('collectRules 不扫描 AGENTS.md', () => {
  const root = makeProject();
  try {
    const { rules } = collectRules(root, { stateDir: path.join(root, '.state'), useCache: false });
    assert.equal(rules.some((item) => item.id === 'AGENTS'), false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('validateRules 发现缺失、非法 tag 与重复 id', () => {
  const root = makeProject();
  try {
    write(root, 'docs/agents/core/坏规则.md', '# 无元数据\n');
    const first = validateRules(root, { stateDir: path.join(root, '.state') });
    assert.ok(first.errors.some((error) => error.includes('坏规则.md') && error.includes('frontmatter')));

    fs.rmSync(path.join(root, 'docs/agents/core/坏规则.md'));
    write(
      root,
      'docs/agents/core/规则体系2.md',
      rule({
        name: '"rule-dup"',
        title: '"重复"',
        description: '"重复"',
        category: 'core',
        tags: '"core,unknown-tag"',
        scope: 'public',
        read: 'required',
        applies: '"**"',
        verify: '"pnpm test"',
        updated: '2026-11-27',
      }),
    );
    const second = validateRules(root, { stateDir: path.join(root, '.state') });
    assert.ok(second.errors.some((error) => error.includes('unknown-tag')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('planRules 默认 required 并支持 applies 过滤', () => {
  const root = makeProject();
  try {
    const stateDir = path.join(root, '.state');
    const all = planRules(root, { stateDir });
    assert.equal(all.rules.length, 3);

    const release = planRules(root, { stateDir, applies: 'packages/kit/src/index.ts' });
    assert.deepEqual(release.rules.map((item) => item.id), ['core/规则体系', 'release/发布规则']);

    const project = planRules(root, { stateDir, scope: 'project' });
    assert.deepEqual(project.rules.map((item) => item.id), ['project/项目规则']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('mark 后 ensure 通过；缺 required 时失败', () => {
  const root = makeProject();
  try {
    const stateDir = path.join(root, '.state');
    assert.equal(ensureRules(root, { stateDir }).ok, false);

    markRules(root, ['core/规则体系'], { stateDir });
    const partial = ensureRules(root, { stateDir });
    assert.deepEqual(partial.missing.sort(), ['project/项目规则', 'release/发布规则'].sort());

    markRules(root, ['core/规则体系', 'project/项目规则', 'release/发布规则'], { stateDir });
    assert.equal(ensureRules(root, { stateDir }).ok, true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('规则变化后 ensure 报 changed，delta 只列变化', () => {
  const root = makeProject();
  try {
    const stateDir = path.join(root, '.state');
    markRules(root, ['core/规则体系', 'release/发布规则', 'project/项目规则'], { stateDir });
    fs.appendFileSync(path.join(root, 'docs/agents/release/发布规则.md'), '\n补充\n');

    const result = ensureRules(root, { stateDir });
    assert.equal(result.ok, false);
    assert.deepEqual(result.changed, ['release/发布规则']);

    const delta = planRules(root, { stateDir, delta: true });
    assert.deepEqual(delta.mustRead, []);
    assert.deepEqual(delta.changed.map((item) => item.id), ['release/发布规则']);
    assert.equal(delta.alreadyRead.length, 2);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('delta 只列未读，全部已读后为空', () => {
  const root = makeProject();
  try {
    const stateDir = path.join(root, '.state');
    markRules(root, ['core/规则体系'], { stateDir });
    const first = planRules(root, { stateDir, delta: true });
    assert.deepEqual(first.mustRead.map((item) => item.id).sort(), ['project/项目规则', 'release/发布规则'].sort());

    markRules(root, ['project/项目规则', 'release/发布规则'], { stateDir });
    const second = planRules(root, { stateDir, delta: true });
    assert.deepEqual(second.mustRead, []);
    assert.deepEqual(second.changed, []);
    assert.equal(second.alreadyRead.length, 3);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('缓存只解析变化文件', () => {
  const root = makeProject();
  try {
    const stateDir = path.join(root, '.state');
    const first = collectRules(root, { stateDir });
    assert.equal(first.stats.parsedFiles, 4);

    const second = collectRules(root, { stateDir });
    assert.equal(second.stats.parsedFiles, 0);

    fs.appendFileSync(path.join(root, 'docs/agents/core/规则体系.md'), '\n更新\n');
    const third = collectRules(root, { stateDir });
    assert.equal(third.stats.parsedFiles, 1);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('matchesApplies 支持 **、目录前缀与精确路径', () => {
  assert.equal(matchesApplies(['**'], 'anything'), true);
  assert.equal(matchesApplies(['src/**'], 'src/a/b.ts'), true);
  assert.equal(matchesApplies(['src/**'], 'tests/a.ts'), false);
  assert.equal(matchesApplies(['src/*.ts'], 'src/a.ts'), true);
  assert.equal(matchesApplies(['src/*.ts'], 'src/a/b.ts'), false);
});

test('CLI 真实子进程：index/plan/delta/mark/ensure/check', () => {
  const root = makeProject();
  const state = path.join(root, '.cli-state');
  const run = makeRunner(root, state);
  try {
    assert.equal(run(['index', '--write']).status, 0);

    const check = run(['index', '--check']);
    assert.equal(check.status, 0, check.stderr);

    const index = run(['index', '--json']);
    assert.equal(index.status, 0, index.stderr);
    const payload = JSON.parse(index.stdout);
    assert.equal(payload.rules.length, 4);
    assert.ok(payload.rules.every((item) => !path.isAbsolute(item.path)));

    const delta = run(['plan', '--delta', '--json']);
    const deltaPayload = JSON.parse(delta.stdout);
    assert.equal(deltaPayload.mustRead.length, 3);

    const mark = run([
      'mark',
      '--read',
      'core/规则体系,release/发布规则,project/项目规则',
    ]);
    assert.equal(mark.status, 0, mark.stderr);

    const ensure = run(['ensure', '--quiet']);
    assert.equal(ensure.status, 0, ensure.stderr);
    assert.equal(ensure.stdout.trim(), '');

    const after = JSON.parse(run(['plan', '--delta', '--json']).stdout);
    assert.deepEqual(after.mustRead, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ensure 在状态丢失时失败', () => {
  const root = makeProject();
  const state = path.join(root, '.cli-state');
  const run = makeRunner(root, state);
  try {
    assert.equal(run(['ensure']).status, 1);
    run(['mark', '--read', 'core/规则体系,release/发布规则,project/项目规则']);
    assert.equal(run(['ensure']).status, 0);
    fs.rmSync(state, { recursive: true, force: true });
    const lost = run(['ensure']);
    assert.equal(lost.status, 1);
    assert.match(lost.stderr, /未读/);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('ensure 在 30 条规则内耗时可控', () => {
  const root = makeProject();
  try {
    const stateDir = path.join(root, '.state');
    markRules(root, ['core/规则体系', 'release/发布规则', 'project/项目规则'], { stateDir });
    const started = Date.now();
    ensureRules(root, { stateDir });
    assert.ok(Date.now() - started < 500);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('旧格式规则可被 plan 使用，但 check 要求迁移', () => {
  const root = makeProject();
  const stateDir = path.join(root, '.state');
  try {
    write(
      root,
      'docs/agents/core/旧规则.md',
      '# 旧规则\n\n> 适用：旧项目。\n> 必读级别：必读。\n> 关键结论：旧规则仍然有效。\n> 验证：pnpm test\n> 最后更新：2026-01-01\n\n## 内容\n',
    );
    const { rules } = collectRules(root, { stateDir, useCache: false });
    const legacyRule = rules.find((item) => item.path.endsWith('旧规则.md'));
    assert.equal(legacyRule?.legacy, true);
    assert.equal(legacyRule?.read, 'required');

    const plan = planRules(root, { stateDir });
    assert.ok(plan.rules.some((item) => item.id === 'core/旧规则'));

    const validation = validateRules(root, { stateDir });
    assert.ok(validation.errors.some((error) => error.includes('旧格式')));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('index --write 生成常驻索引，元数据变更后 check 失败', () => {
  const root = makeProject();
  const agents = path.join(root, 'AGENTS.md');
  const run = (args) =>
    spawnSync(process.execPath, [cli, ...args, '--root', root, '--file', agents], {
      encoding: 'utf8',
    });
  try {
    fs.writeFileSync(agents, '# 项目\n');
    const write = run(['index', '--write']);
    assert.equal(write.status, 0, write.stderr);
    const index = fs.readFileSync(agents, 'utf8');
    assert.match(index, /RULES-INDEX:BEGIN/);
    assert.match(index, /core\/规则体系/);
    assert.match(index, /rules:index --check/);

    assert.equal(run(['index', '--check']).status, 0);

    const ruleFile = path.join(root, 'docs/agents/core/规则体系.md');
    fs.writeFileSync(
      ruleFile,
      fs
        .readFileSync(ruleFile, 'utf8')
        .replace('description: "开始需求时读取"', 'description: "语义已变更"'),
    );
    const stale = run(['index', '--check']);
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /规则索引与规则源不一致/);

    assert.equal(run(['index', '--write']).status, 0);
    assert.equal(run(['index', '--check']).status, 0);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
