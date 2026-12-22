import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkI18n } from '../src/i18n.mjs';

async function withTemp(fn) {
  const dir = await mkdtemp(join(tmpdir(), 'uilo-i18n-check-'));
  try {
    await fn(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

const write = async (file, content) => {
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, content);
};

const writeJson = (file, data) => write(file, `${JSON.stringify(data, null, 2)}\n`);

async function writeComponent(
  root,
  { zh, en, files = {}, examples = true, exampleLocales = ['en-US'], i18n = true } = {},
) {
  await writeJson(join(root, 'package.json'), {
    name: '@uilo/kit-foo',
    version: '0.0.0',
    uilo: { name: 'UFoo', ...(i18n === true ? {} : { i18n }) },
  });
  if (zh !== undefined) await writeJson(join(root, 'src/i18n/zh-CN.json'), zh);
  if (en !== undefined) await writeJson(join(root, 'src/i18n/en-US.json'), en);
  for (const [locale, data] of Object.entries(files)) {
    await writeJson(join(root, 'src/i18n', `${locale}.json`), data);
  }
  if (examples) {
    await write(join(root, 'examples/BasicDemo.vue'), '<template><p>中文示例</p></template>\n');
    for (const locale of exampleLocales) {
      await write(
        join(root, 'examples', `BasicDemo.${locale}.vue`),
        '<template><p>English demo</p></template>\n',
      );
    }
  }
}

const META = {
  'meta.title': '示例',
  'meta.description': '示例描述',
  'examples.BasicDemo': '基础用法',
};
const META_EN = {
  'meta.title': 'Example',
  'meta.description': 'Example description',
  'examples.BasicDemo': 'Basic usage',
};

function run(root) {
  const failures = [];
  checkI18n({ root, component: true, report: (message) => failures.push(message) });
  return failures;
}

test('扁平点分 key、meta 与示例配置完整时通过', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { zh: META, en: META_EN });
    assert.deepEqual(run(root), []);
  });
});

test('未配置 src/i18n 时跳过', async () => {
  await withTemp(async (root) => {
    await writeJson(join(root, 'package.json'), { uilo: { name: 'UFoo' } });
    assert.deepEqual(run(root), []);
  });
});

test('uilo.i18n=false 时跳过', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { i18n: false, zh: { 'examples.BasicDemo': '基础' } });
    assert.deepEqual(run(root), []);
  });
});

test('嵌套语言包报错并提示使用扁平 key', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, {
      zh: { ...META, examples: { BasicDemo: '基础用法' } },
      en: META_EN,
    });
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('扁平点分 key')));
  });
});

test('缺少英文示例标题时报错', async () => {
  await withTemp(async (root) => {
    const en = { ...META_EN };
    delete en['examples.BasicDemo'];
    await writeComponent(root, { zh: META, en });
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('examples.BasicDemo')));
  });
});

test('英文示例残留中文时报错', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { zh: META, en: META_EN });
    await write(join(root, 'examples/BasicDemo.en-US.vue'), '<template><p>中文</p></template>\n');
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('仍含中文')));
  });
});

test('缺少中文 meta 标题时报错', async () => {
  await withTemp(async (root) => {
    const zh = { ...META };
    delete zh['meta.title'];
    await writeComponent(root, { zh, en: META_EN });
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('meta.title')));
  });
});

test('配置单语言时只校验该语言，不要求英文示例', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { zh: META, i18n: 'zh-CN', exampleLocales: [] });
    assert.deepEqual(run(root), []);
  });
});

test('对象配置单语言通过', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, {
      zh: META,
      i18n: { locales: ['zh-CN'] },
      exampleLocales: [],
    });
    assert.deepEqual(run(root), []);
  });
});

test('配置多语言时按全部语言校验，示例与 key 需齐全', async () => {
  await withTemp(async (root) => {
    const ja = {
      'meta.title': '例',
      'meta.description': '説明',
      'examples.BasicDemo': '基本',
    };
    await writeComponent(root, {
      files: { 'zh-CN': META, 'en-US': META_EN, 'ja-JP': ja },
      i18n: ['zh-CN', 'en-US', 'ja-JP'],
      exampleLocales: ['en-US', 'ja-JP'],
    });
    assert.deepEqual(run(root), []);
  });
});

test('语言间 key 缺失、多余与空值时报错', async () => {
  await withTemp(async (root) => {
    const en = { ...META_EN, 'extra.key': 'x', 'meta.title': '' };
    delete en['meta.description'];
    await writeComponent(root, { zh: META, en });
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('缺少 key meta.description')));
    assert.ok(failures.some((message) => message.includes('多余 key extra.key')));
    assert.ok(failures.some((message) => message.includes('空值 meta.title')));
  });
});

test('非源语言允许 props/slots/events/examples 文档类额外 key', async () => {
  await withTemp(async (root) => {
    const en = {
      ...META_EN,
      'props.variant': 'Variants.',
      'slots.default': 'Content.',
      'events.click': 'Click.',
      'examples.ExtraDemo': 'Extra.',
    };
    await writeComponent(root, { zh: META, en });
    assert.deepEqual(run(root), []);
  });
});

test('默认仍要求双语语言包', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { zh: META });
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('缺少 src/i18n/en-US.json')));
  });
});

test('配置了 uilo.i18n 但缺少 src/i18n 时报错', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { i18n: 'zh-CN', examples: false });
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('缺少 src/i18n 目录')));
  });
});

test('语言列表首项不是 zh-CN 时报错', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { en: META_EN, i18n: ['en-US'] });
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('第一项必须是源语言 zh-CN')));
  });
});

test('语言列表为空时报错', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { zh: META, i18n: { locales: [] } });
    const failures = run(root);
    assert.ok(failures.some((message) => message.includes('非空语言数组')));
  });
});

const cli = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'cli.mjs');

test('组件目录可直接运行 check-i18n', async () => {
  await withTemp(async (root) => {
    await writeComponent(root, { zh: META, en: META_EN });
    const result = spawnSync(process.execPath, [cli, 'check-i18n', '--component', root], {
      encoding: 'utf8',
    });
    assert.equal(result.status, 0);
    assert.match(result.stdout, /I18n check passed/);
  });
});

test('组件根目录执行 uilo-rules check 自动检查国际化', async () => {
  await withTemp(async (root) => {
    const en = { ...META_EN };
    delete en['examples.BasicDemo'];
    await writeComponent(root, { zh: META, en });
    await write(join(root, 'AGENTS.md'), '# 规则\n');
    await write(join(root, 'docs/agents/AGENTS.md'), '# 规则\n');
    await mkdir(join(root, 'tests'), { recursive: true });

    const result = spawnSync(process.execPath, [cli, 'check'], { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /examples.BasicDemo/);
  });
});
