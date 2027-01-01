import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';

import { agentsBodyBytes, collectRules, composeAgents, readRulesConfig } from '../src/index.mjs';
import {
  checkGithubTokenRule,
  checkHeader,
  checkPlaintextTokens,
  checkProjectRules,
  GITHUB_TOKEN_SERVICE,
  runRulesCheck,
} from '../src/rules-check.mjs';

async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'uilo-agents-md-check-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const KEYCHAIN_READ = `security find-generic-password -s ${GITHUB_TOKEN_SERVICE} -w`;

async function writeRules(root, { agents, doc }) {
  await writeFile(join(root, 'AGENTS.md'), agents);
  const dir = join(root, 'docs', 'agents', 'security');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, 'credentials.md'), doc);
}

function run(check, root) {
  const failures = [];
  check(root, (message) => failures.push(message));
  return failures;
}

test('根规则与专题都登记 Keychain 获取方式时通过', async () => {
  await withTemp(async (root) => {
    await writeRules(root, {
      agents: `- GitHub 远端操作现取 \`TOK=$(${KEYCHAIN_READ})\`，禁止回显。\n`,
      doc: `# 凭据\n\n${GITHUB_TOKEN_SERVICE}\n\n需 \`Administration: write\` 权限。\n`,
    });
    assert.deepEqual(run(checkGithubTokenRule, root), []);
  });
});

test('根规则缺少 Keychain 获取结论时报错', async () => {
  await withTemp(async (root) => {
    await writeRules(root, {
      agents: '- 凭据放 Keychain。\n',
      doc: `${GITHUB_TOKEN_SERVICE}\nAdministration: write\n`,
    });
    const failures = run(checkGithubTokenRule, root);
    assert.equal(failures.length, 1);
    assert.match(failures[0], /AGENTS\.md/);
  });
});

test('专题缺少删库权限说明时报错', async () => {
  await withTemp(async (root) => {
    await writeRules(root, {
      agents: KEYCHAIN_READ,
      doc: `${GITHUB_TOKEN_SERVICE}\n`,
    });
    const failures = run(checkGithubTokenRule, root);
    assert.equal(failures.length, 1);
    assert.match(failures[0], /Administration: write/);
  });
});

test('扫描到疑似明文 token 时只报位置不回显内容', async () => {
  await withTemp(async (root) => {
    const token = `github_pat_${'a'.repeat(40)}`;
    await mkdir(join(root, 'docs'), { recursive: true });
    await writeFile(join(root, 'docs', 'leak.md'), `# 示例\n\ntoken: ${token}\n`);
    const failures = run(checkPlaintextTokens, root);
    assert.equal(failures.length, 1);
    assert.match(failures[0], /docs\/leak\.md:3/);
    assert.ok(!failures[0].includes(token));
  });
});

test('索引不计入 AGENTS.md 正文体积', async () => {
  await withTemp(async (root) => {
    await writeFile(join(root, 'AGENTS.project.md'), '# 项目规则\n');
    const dir = join(root, 'docs', 'agents', 'core');
    await mkdir(dir, { recursive: true });
    await writeFile(
      join(dir, '规则.md'),
      '---\nname: core-demo\ndescription: "测试"\n---\n\n# 规则\n\n## 关键结论\n\n短正文。\n',
    );
    const { rules } = collectRules(root, { useCache: false });
    const config = readRulesConfig(root);
    const body = composeAgents(root, rules, config, { withIndex: false });
    assert.equal(agentsBodyBytes(root, rules, config), Buffer.byteLength(body, 'utf8'));
    assert.doesNotMatch(body, /## 按需索引/);
  });
});

test('跳过 node_modules 且无明文时不报错', async () => {
  await withTemp(async (root) => {
    await mkdir(join(root, 'node_modules', 'pkg'), { recursive: true });
    await writeFile(
      join(root, 'node_modules', 'pkg', 'index.js'),
      `const token = 'github_pat_${'b'.repeat(40)}';\n`,
    );
    await writeFile(join(root, 'notes.md'), '按 Keychain 读取，不写明文。\n');
    assert.deepEqual(run(checkPlaintextTokens, root), []);
  });
});

test('checkHeader 要求 frontmatter name/description', async () => {
  await withTemp(async (root) => {
    const file = join(root, 'a.md');
    await writeFile(file, '---\ndescription: "d"\n---\n\n## 关键结论\n');
    const failures = [];
    checkHeader(file, (message) => failures.push(message));
    assert.equal(failures.length, 1);
    assert.match(failures[0], /缺少 name/);
  });
});

test('checkHeader 完整 frontmatter 通过且不要求关键结论', async () => {
  await withTemp(async (root) => {
    const file = join(root, 'a.md');
    await writeFile(file, '---\nname: a\ndescription: "d"\n---\n\n正文。\n');
    const failures = [];
    checkHeader(file, (message) => failures.push(message));
    assert.deepEqual(failures, []);
  });
});

test('docs/agents.project 无 README 也通过', async () => {
  await withTemp(async (root) => {
    const dir = join(root, 'docs', 'agents.project');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, '规则.md'), '---\nname: proj\ndescription: "d"\n---\n\n正文。\n');
    assert.deepEqual(run(checkProjectRules, root), []);
  });
});

test('docs/agents.project 规则缺 frontmatter 时报错', async () => {
  await withTemp(async (root) => {
    const dir = join(root, 'docs', 'agents.project');
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, '规则.md'), '# 规则\n');
    const failures = run(checkProjectRules, root);
    assert.match(failures.join('\n'), /缺少/);
  });
});

test('未挂载 docs/agents/AGENTS.md 的项目规则校验通过', async () => {
  await withTemp(async (root) => {
    await writeFile(join(root, 'AGENTS.project.md'), '# 项目规则\n');
    await writeFile(join(root, 'AGENTS.md'), '# demo\n');
    const { failures } = runRulesCheck({ root });
    assert.deepEqual(failures, []);
  });
});
