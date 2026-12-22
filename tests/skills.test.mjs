import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import {
  collectRules,
  collectSkills,
  composeAgents,
  readRulesConfig,
  validateRules,
} from '../src/index.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const cli = path.join(here, '..', 'src', 'cli.mjs');

const run = (cwd, args = []) =>
  spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });

const parseJson = (result) => JSON.parse(result.stdout);

const write = (root, rel, content) => {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const frontmatter = ({ name, description }, title = 'Skill') =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${title}\n`;

const writeSkill = (root, dir, { name, description, body = '技能正文。' }) => {
  write(root, `${dir}/SKILL.md`, `${frontmatter({ name, description })}\n${body}\n`);
};

const makeRoot = (t) => {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-rules-skills-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  return root;
};

const writeBaseRules = (root) => {
  write(root, 'docs/agents/AGENTS.md', '# 规则\n');
  write(
    root,
    'docs/agents/core/规则体系.md',
    frontmatter({ name: 'core-rules', description: '开始任务前读取' }, '规则体系'),
  );
};

const writeConfig = (root, rules) => write(root, 'uilo.config.json', JSON.stringify({ rules }));

const writeSkillFixture = (root) => {
  writeSkill(root, 'skills/project-b', { name: 'skill-b', description: 'Skill B' });
  writeSkill(root, 'skills/project-a', { name: 'skill-a', description: 'Skill A' });
  writeSkill(root, 'skills/archive', { name: 'skill-archive', description: '归档 Skill' });
  writeSkill(root, 'extras/exact-skill', { name: 'exact-skill', description: 'Exact Skill' });
  write(root, 'skills/README.md', '# 说明\n');
  writeSkill(root, 'tooling/kit/skills/uilo-kit', {
    name: 'uilo-kit',
    description: 'Kit Skill',
  });
  writeSkill(root, 'tooling/kit/skills/uilo-kit-zh-cn', {
    name: 'uilo-kit-zh-cn',
    description: 'Kit 中文 Skill',
  });
};

test('collectSkills 按 glob 分组返回统一绝对基准与相对入口', (t) => {
  const root = makeRoot(t);
  writeSkillFixture(root);
  writeConfig(root, {
    always: [],
    resident: [],
    skills: [
      { name: '项目 Skill', glob: 'skills/*', exclude: ['skills/archive'] },
      { name: 'Kit Skill', glob: 'tooling/kit/skills/*' },
      'extras/exact-skill',
    ],
  });

  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  const result = collectSkills(root, config);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    result.groups.map((group) => group.name),
    ['项目 Skill', 'Kit Skill', 'extras/exact-skill'],
  );
  assert.equal(result.groups[0].baseDir, path.join(root, 'skills'));
  assert.deepEqual(
    result.groups[0].skills.map((skill) => [skill.name, skill.entry, skill.path]),
    [
      ['skill-a', 'project-a/SKILL.md', 'skills/project-a/SKILL.md'],
      ['skill-b', 'project-b/SKILL.md', 'skills/project-b/SKILL.md'],
    ],
  );
  assert.equal(result.groups[1].baseDir, path.join(root, 'tooling', 'kit', 'skills'));
  assert.deepEqual(
    result.groups[1].skills.map((skill) => [skill.name, skill.entry]),
    [
      ['uilo-kit', 'uilo-kit/SKILL.md'],
      ['uilo-kit-zh-cn', 'uilo-kit-zh-cn/SKILL.md'],
    ],
  );
  assert.equal(result.groups[2].baseDir, path.join(root, 'extras', 'exact-skill'));
  assert.deepEqual(
    result.groups[2].skills.map((skill) => [skill.name, skill.entry]),
    [['exact-skill', 'SKILL.md']],
  );
});

test('字符串简写以 glob 为组名并支持排除', (t) => {
  const root = makeRoot(t);
  writeSkillFixture(root);
  writeConfig(root, {
    always: [],
    resident: [],
    skills: [{ name: '排除归档', glob: '**/SKILL.md', exclude: ['**/archive/**'] }],
  });
  const result = collectSkills(root, readRulesConfig(root));
  assert.deepEqual(result.errors, []);
  assert.equal(result.groups.length, 1);
  assert.equal(result.groups[0].baseDir, root);
  assert.equal(
    result.groups[0].skills.some((skill) => skill.name === 'skill-archive'),
    false,
  );
});

test('同一父目录下多个 glob 仍各自独立分组并各声明一次基准目录', (t) => {
  const root = makeRoot(t);
  writeBaseRules(root);
  writeSkillFixture(root);
  writeConfig(root, {
    always: [],
    resident: [],
    skills: [
      { name: 'Project Skills', glob: 'skills/project-*' },
      { name: 'Archive Skills', glob: 'skills/archive*' },
    ],
  });
  const config = readRulesConfig(root);
  const result = collectSkills(root, config);
  assert.deepEqual(result.errors, []);
  assert.deepEqual(
    result.groups.map((group) => group.name),
    ['Project Skills', 'Archive Skills'],
  );
  assert.equal(result.groups[0].baseDir, path.join(root, 'skills'));
  assert.equal(result.groups[1].baseDir, path.join(root, 'skills'));
  assert.deepEqual(
    result.groups[0].skills.map((skill) => skill.name),
    ['skill-a', 'skill-b'],
  );
  assert.deepEqual(
    result.groups[1].skills.map((skill) => skill.name),
    ['skill-archive'],
  );
  const { rules } = collectRules(root, { useCache: false });
  const agents = composeAgents(root, rules, config);
  assert.match(agents, /### Project Skills[\s\S]*### Archive Skills/);
  assert.equal(agents.split(`> 基准目录：\`${path.join(root, 'skills')}\``).length - 1, 2);
});

test('composeAgents 输出规则分组与独立 Skill 分组绝对基准', (t) => {
  const root = makeRoot(t);
  writeBaseRules(root);
  write(
    root,
    'docs/agents.project/项目规则.md',
    frontmatter({ name: 'project-rule', description: '项目规则说明' }, '项目规则'),
  );
  writeSkillFixture(root);
  writeConfig(root, {
    always: [],
    resident: [],
    skills: [
      { name: '项目 Skill', glob: 'skills/*', exclude: ['skills/archive'] },
      { name: 'Kit Skill', glob: 'tooling/kit/skills/*' },
    ],
    outputs: ['AGENTS.md', 'CLAUDE.md'],
  });
  const { rules } = collectRules(root, { useCache: false });
  const agents = composeAgents(root, rules, readRulesConfig(root));

  assert.match(agents, /## 规则索引/);
  assert.match(agents, /### 公共规则/);
  assert.match(agents, /### 项目规则/);
  assert.match(agents, /### 项目 Skill/);
  assert.match(agents, /### Kit Skill/);
  assert.ok(agents.indexOf('## 规则索引') < agents.indexOf('## Skill 索引（按需）'));
  for (const base of [
    path.join(root, 'docs', 'agents'),
    path.join(root, 'docs', 'agents.project'),
    path.join(root, 'skills'),
    path.join(root, 'tooling', 'kit', 'skills'),
  ]) {
    assert.equal(agents.split(`> 基准目录：\`${base}\``).length - 1, 1, base);
  }
  assert.match(agents, /- `core\/规则体系` — 开始任务前读取/);
  assert.match(agents, /- `项目规则` — 项目规则说明/);
  assert.match(agents, /- `skill-a` — Skill A\n {2}- 入口：`project-a\/SKILL.md`/);
  assert.match(agents, /- `uilo-kit` — Kit Skill\n {2}- 入口：`uilo-kit\/SKILL.md`/);
  assert.doesNotMatch(agents, /技能正文/);
  assert.doesNotMatch(agents, /skills\/project-a\/SKILL\.md/);

  const withoutIndex = composeAgents(root, rules, readRulesConfig(root), {
    withIndex: false,
  });
  assert.doesNotMatch(withoutIndex, /## 规则索引|## Skill 索引/);
});

test('collectSkills 与 validateRules 报告未匹配、元数据与重复错误', (t) => {
  const root = makeRoot(t);
  writeBaseRules(root);
  writeSkillFixture(root);
  write(root, 'skills/broken/SKILL.md', '# 缺少 frontmatter\n');
  write(root, 'skills/bad-name/SKILL.md', frontmatter({ name: 'Bad_Name', description: 'bad' }));
  write(root, 'skills/duplicate/SKILL.md', frontmatter({ name: 'skill-a', description: '重复' }));
  writeConfig(root, {
    always: [],
    resident: [],
    skills: [
      { name: '项目 Skill', glob: 'skills/*' },
      { name: '重复组', glob: 'skills/*' },
    ],
  });
  const config = readRulesConfig(root);
  assert.equal(config.error, null);
  const { errors } = validateRules(root, { stateDir: path.join(root, '.state') });
  assert.ok(errors.some((error) => error.includes('缺少 frontmatter')));
  assert.ok(errors.some((error) => error.includes('name 必须是小写 kebab-case')));
  assert.ok(errors.some((error) => error.includes('Skill name 重复（skill-a）')));

  writeConfig(root, {
    always: [],
    resident: [],
    skills: [{ name: '缺失 Skill', glob: 'missing/*' }],
  });
  const missingConfig = readRulesConfig(root);
  assert.equal(missingConfig.error, null);
  const missing = collectSkills(root, missingConfig);
  assert.ok(missing.errors.some((error) => error.includes('未匹配到任何 SKILL.md')));
});

test('rules.skills 非法形态、越界与重复组名在配置读取时报错', (t) => {
  const root = makeRoot(t);
  const cases = [
    [{ skills: 'skills/*' }, /rules\.skills 必须是数组/],
    [{ skills: ['/abs/skills/*'] }, /仓库内相对 glob 路径/],
    [{ skills: ['../outside/*'] }, /仓库内相对 glob 路径/],
    [{ skills: ['!skills/archive'] }, /仓库内相对 glob 路径/],
    [
      { skills: [{ name: 'x', glob: 'skills/*', exclude: ['/abs'] }] },
      /exclude 必须是仓库内相对 glob 路径/,
    ],
    [
      {
        skills: [
          { name: 'x', glob: 'skills/*' },
          { name: 'x', glob: 'other/*' },
        ],
      },
      /分组名重复/,
    ],
  ];
  for (const [rules, pattern] of cases) {
    writeConfig(root, { always: [], resident: [], ...rules });
    assert.match(readRulesConfig(root).error ?? '', pattern);
  }
});

test('CLI build/check 接入 Skill 分组并在元数据变更时报过期', (t) => {
  const root = makeRoot(t);
  writeBaseRules(root);
  writeSkillFixture(root);
  writeConfig(root, {
    always: [],
    resident: [],
    skills: [{ name: '项目 Skill', glob: 'skills/*', exclude: ['skills/archive'] }],
    outputs: ['AGENTS.md', 'CLAUDE.md'],
  });

  const built = run(root, ['build', '--json']);
  assert.equal(built.status, 0, built.stderr);
  const agents = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  assert.match(agents, /## Skill 索引（按需）/);
  assert.match(agents, /> 基准目录：`[^`]*\/skills`/);
  assert.equal(fs.readFileSync(path.join(root, 'CLAUDE.md'), 'utf8'), agents);

  const checked = run(root, ['check', '--only', 'rules,agents', '--json']);
  assert.equal(checked.status, 0, checked.stdout);

  const skillFile = path.join(root, 'skills', 'project-a', 'SKILL.md');
  fs.writeFileSync(
    skillFile,
    fs.readFileSync(skillFile, 'utf8').replace('Skill A', 'Skill A 更新'),
  );
  const stale = run(root, ['check', '--only', 'rules,agents', '--json']);
  assert.equal(stale.status, 1);
  const staleDoc = parseJson(stale);
  assert.ok(
    staleDoc.diagnostics.some(
      (item) => item.code === 'agents/outdated' && item.path === 'AGENTS.md',
    ),
  );
  const rebuilt = run(root, ['build', '--json']);
  assert.equal(rebuilt.status, 0, rebuilt.stderr);
  assert.equal(run(root, ['check', '--only', 'rules,agents', '--json']).status, 0);
});

test('CLI build 在 Skill glob 未匹配时失败且不写生成物', (t) => {
  const root = makeRoot(t);
  writeBaseRules(root);
  writeConfig(root, {
    always: [],
    resident: [],
    skills: [{ name: '缺失 Skill', glob: 'missing/*' }],
  });
  const built = run(root, ['build', '--json']);
  assert.equal(built.status, 1);
  assert.match(built.stdout, /未匹配到任何 SKILL\.md/);
  assert.equal(fs.existsSync(path.join(root, 'AGENTS.md')), false);

  const checked = run(root, ['check', '--only', 'rules,agents', '--json']);
  assert.equal(checked.status, 1);
  assert.match(checked.stdout, /未匹配到任何 SKILL\.md/);
});

test('workspace 构建使用各嵌套仓库自己的 Skill 分组与基准目录', (t) => {
  const root = makeRoot(t);
  writeBaseRules(root);
  writeConfig(root, { always: [], resident: [], skills: [] });
  const nested = path.join(root, 'packages', 'demo');
  fs.mkdirSync(path.join(nested, '.git'), { recursive: true });
  write(
    nested,
    'docs/agents/core/demo.md',
    frontmatter({ name: 'demo-rule', description: '演示规则' }, '演示'),
  );
  write(nested, 'AGENTS.project.md', '# 演示项目\n');
  write(
    nested,
    '.gitmodules',
    '[submodule "docs/agents/core"]\n\tpath = docs/agents/core\n\turl = git@github.com:UiloOrg/agent-rules-core.git\n',
  );
  write(nested, 'pnpm-lock.yaml', "lockfileVersion: '9.0'\n");
  write(
    nested,
    'package.json',
    JSON.stringify({
      name: '@uilo/demo',
      version: '0.1.0',
      scripts: { 'test:rules': 'uilo-rules check --only agents' },
      devDependencies: { '@uilo/config': '^0.1.0', '@uilo/cli-rules': '^0.1.0' },
    }),
  );
  writeSkill(nested, 'skills/demo-skill', { name: 'demo-skill', description: '演示 Skill' });
  writeConfig(nested, { always: [], resident: [], skills: ['skills/*'] });

  const built = run(root, ['build', '--workspace', '--json']);
  assert.equal(built.status, 0, built.stdout);
  const rootAgents = fs.readFileSync(path.join(root, 'AGENTS.md'), 'utf8');
  const nestedAgents = fs.readFileSync(path.join(nested, 'AGENTS.md'), 'utf8');
  assert.doesNotMatch(rootAgents, /## Skill 索引/);
  assert.match(nestedAgents, /## Skill 索引（按需）/);
  assert.match(
    nestedAgents,
    new RegExp(`> 基准目录：\`${path.join(fs.realpathSync(nested), 'skills')}\``),
  );
  assert.match(nestedAgents, /- `demo-skill` — 演示 Skill\n {2}- 入口：`demo-skill\/SKILL\.md`/);
  const checked = run(root, ['check', '--only', 'rules,agents', '--workspace', '--json']);
  assert.equal(checked.status, 0, checked.stdout);
});
