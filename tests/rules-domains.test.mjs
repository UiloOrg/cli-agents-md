import assert from 'node:assert/strict';
import fs, { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { domains, resolveDomain } from '@uilo/config/rules';

import { discoverRuleRoots } from '../src/agents.mjs';
import { collectRules, composeAgents, readRulesConfig, validateRules } from '../src/index.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const hasMonorepoRoot =
  existsSync(path.join(repoRoot, 'docs', 'agents')) &&
  existsSync(path.join(repoRoot, 'packages', 'kit', 'packages', 'basic', 'badge'));

const write = (dir, rel, content) => {
  const file = path.join(dir, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
};

const front = ({ name, description }) =>
  `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${description}\n`;

test('每个仓库都能解析出规则域', { skip: !hasMonorepoRoot }, () => {
  const repos = discoverRuleRoots(repoRoot);
  assert.ok(repos.includes('packages/kit/packages/basic/badge'));
  for (const rel of repos) {
    assert.notEqual(resolveDomain(rel), null, rel);
  }
});

test('域配置引用的规则在根仓全量规则库中存在', { skip: !hasMonorepoRoot }, () => {
  const { rules } = collectRules(repoRoot, { useCache: false });
  const known = new Set(rules.map((rule) => rule.id));
  for (const [name, config] of Object.entries(domains)) {
    for (const id of config.always) {
      assert.ok(known.has(id), `${name} 引用不存在的规则：${id}`);
    }
  }
});

test('未挂载的域规则在生成时跳过且不报错', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-domain-'));
  try {
    write(dir, 'docs/agents/core/a.md', front({ name: '"core-a"', description: '"规则 A"' }));
    write(dir, 'docs/agents/core/b.md', front({ name: '"core-b"', description: '"规则 B"' }));
    write(
      dir,
      'uilo.config.mjs',
      "export default { rules: { always: ['core/a', 'security/未挂载'] } };\n",
    );
    const { errors } = validateRules(dir, { stateDir: path.join(dir, '.state') });
    assert.deepEqual(errors, []);
    const { rules } = collectRules(dir, {
      stateDir: path.join(dir, '.state'),
      useCache: false,
    });
    const agents = composeAgents(dir, rules, readRulesConfig(dir));
    assert.match(agents, /`[^`]*docs\/agents\/core\/a\.md` — 启动必读全文。/);
    assert.doesNotMatch(agents, /security\/未挂载/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
