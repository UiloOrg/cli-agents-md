import assert from 'node:assert/strict';
import fs from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { discoverRuleRoots } from '../src/agents.mjs';

test('discoverRuleRoots 不跳过名为 press 的规则包', (t) => {
  const root = fs.mkdtempSync(path.join(tmpdir(), 'uilo-agents-md-roots-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const docsPackage = path.join(root, 'packages', 'cli', 'packages', 'press');
  fs.mkdirSync(path.join(docsPackage, 'docs', 'agents'), { recursive: true });
  fs.mkdirSync(path.join(docsPackage, '.git'), { recursive: true });
  fs.writeFileSync(path.join(docsPackage, 'package.json'), '{}');
  const nodeDocs = path.join(root, 'packages', 'cli', 'docs', 'agents');
  fs.mkdirSync(nodeDocs, { recursive: true });

  assert.deepEqual(discoverRuleRoots(root), ['packages/cli/packages/press']);
});
