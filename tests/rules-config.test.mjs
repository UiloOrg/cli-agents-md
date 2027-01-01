import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';

import { readRulesConfig } from '../src/index.mjs';

const makeRoot = () => fs.mkdtempSync(path.join(os.tmpdir(), 'uilo-agents-md-config-'));

const write = (root, name, content) => fs.writeFileSync(path.join(root, name), content);

test('读取 uilo.config 的 rules 段并忽略旧 rules.config', () => {
  const root = makeRoot();
  try {
    write(root, 'uilo.config.mjs', "export default { rules: { always: ['core/uilo'] } };\n");
    write(root, 'rules.config.mjs', "export default { always: ['core/legacy'] };\n");
    const config = readRulesConfig(root);
    assert.equal(config.error, null);
    assert.deepEqual(config.always, ['core/uilo']);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('仅存在旧 rules.config 时不再兼容读取', () => {
  const root = makeRoot();
  try {
    write(root, 'rules.config.mjs', "export default { always: ['core/legacy'] };\n");
    const config = readRulesConfig(root);
    assert.equal(config.error, null);
    assert.deepEqual(config.always, []);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('读取 uilo.config.json 并过滤非字符串', () => {
  const root = makeRoot();
  try {
    write(root, 'uilo.config.json', '{"rules":{"always":["core/a",1]}}\n');
    const config = readRulesConfig(root);
    assert.equal(config.error, null);
    assert.deepEqual(config.always, ['core/a']);
    assert.equal(config.sources[0].name, '项目说明');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
