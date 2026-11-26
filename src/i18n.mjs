import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { scanComponents } from './sub-components.mjs';

const LOCALES = ['zh-CN', 'en-US'];
const HAN = /[\u4e00-\u9fff]/;

const readIfExists = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

const readJson = (file, report, label) => {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    report(`${label}：无法解析 ${file}（${error.message}）`);
    return null;
  }
};

const flatErrors = (data, label) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return ['语言包必须是对象'];
  const errors = [];
  for (const [key, value] of Object.entries(data)) {
    if (value && typeof value === 'object') {
      errors.push(`应使用扁平点分 key，禁止嵌套对象：${key}`);
    } else if (typeof value !== 'string') {
      errors.push(`值必须是字符串：${key}`);
    }
  }
  return errors.map((error) => `${label}：${error}`);
};

const hasText = (data, key) => typeof data[key] === 'string' && data[key].trim().length > 0;

const loadLocales = (item, report) => {
  const i18nDir = join(item.dir, 'src', 'i18n');
  const locales = {};
  for (const locale of LOCALES) {
    const file = join(i18nDir, `${locale}.json`);
    if (!existsSync(file)) {
      report(`${item.name}：缺少 src/i18n/${locale}.json`);
      continue;
    }
    locales[locale] = readJson(file, report, item.name);
    if (locales[locale]) {
      for (const error of flatErrors(locales[locale], `${item.name}/${locale}`)) report(error);
    }
  }
  return locales;
};

const checkMeta = (item, locales, report) => {
  for (const locale of LOCALES) {
    const data = locales[locale];
    if (!data) continue;
    for (const key of ['meta.title', 'meta.description']) {
      if (!hasText(data, key)) report(`${item.name}/${locale}：缺少 ${key}`);
    }
  }
};

const checkExample = (item, file, locales, report) => {
  const name = file.replace(/\.vue$/, '');
  const source = readIfExists(join(item.dir, 'examples', file));
  const englishFile = join(item.dir, 'examples', `${name}.en-US.vue`);
  if (HAN.test(source)) {
    if (!existsSync(englishFile)) {
      report(`${item.name}：examples/${file} 含中文文案，缺少 ${name}.en-US.vue`);
    } else if (HAN.test(readIfExists(englishFile))) {
      report(`${item.name}：examples/${name}.en-US.vue 仍含中文文案`);
    }
  }
  if (!hasText(locales['en-US'] ?? {}, `examples.${name}`)) {
    report(`${item.name}/en-US：缺少 examples.${name}`);
  }
};

const checkExamples = (item, locales, report) => {
  const examplesDir = join(item.dir, 'examples');
  if (!existsSync(examplesDir)) return;
  for (const file of readdirSync(examplesDir)) {
    if (!file.endsWith('.vue') || file.endsWith('.en-US.vue')) continue;
    checkExample(item, file, locales, report);
  }
};

const checkPackage = (item, report) => {
  const manifestText = readIfExists(join(item.dir, 'package.json'));
  let manifest;
  try {
    manifest = manifestText ? JSON.parse(manifestText) : {};
  } catch {
    manifest = {};
  }
  if (manifest.uilo?.i18n === false) return false;
  if (!existsSync(join(item.dir, 'src', 'i18n'))) return false;

  const locales = loadLocales(item, report);
  checkMeta(item, locales, report);
  checkExamples(item, locales, report);
  return true;
};

/**
 * 校验组件国际化配置：语言包 key 必须为扁平点分形式，meta 与示例标题需中英齐全。
 * 未配置 src/i18n 或 package.json 显式 uilo.i18n=false 时跳过。
 */
export const checkI18n = ({ root, component = false, report = () => undefined } = {}) => {
  const packages = scanComponents(root, component);
  let checked = 0;
  for (const item of packages) {
    if (checkPackage(item, report)) checked += 1;
  }
  return checked;
};
