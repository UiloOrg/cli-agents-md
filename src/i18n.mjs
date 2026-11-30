import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { scanComponents } from './sub-components.mjs';

export const DEFAULT_LOCALES = ['zh-CN', 'en-US'];
const LOCALE_PATTERN = /^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]+)*$/;
const DOC_KEY_PATTERN = /^(?:props|slots|events|examples)\./;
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

const normalizeLocales = (value, itemName, report) => {
  const raw = typeof value === 'string' ? [value] : value;
  if (!Array.isArray(raw) || raw.length === 0) {
    report(`${itemName}：uilo.i18n 必须是非空语言数组或 { locales: [] }`);
    return [];
  }
  const locales = [];
  for (const locale of raw) {
    if (typeof locale !== 'string' || !LOCALE_PATTERN.test(locale)) {
      report(`${itemName}：无效语言代码 ${String(locale)}`);
      continue;
    }
    if (locales.includes(locale)) {
      report(`${itemName}：语言重复 ${locale}`);
      continue;
    }
    locales.push(locale);
  }
  if (locales.length > 0 && locales[0] !== 'zh-CN') {
    report(`${itemName}：uilo.i18n 第一项必须是源语言 zh-CN`);
    return [];
  }
  return locales;
};

const resolveLocales = (value, itemName, report) => {
  if (value === undefined || value === true) return DEFAULT_LOCALES;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    if (!('locales' in value)) {
      report(`${itemName}：uilo.i18n 对象必须包含 locales`);
      return [];
    }
    return normalizeLocales(value.locales, itemName, report);
  }
  return normalizeLocales(value, itemName, report);
};

const loadLocales = (item, localeList, report) => {
  const i18nDir = join(item.dir, 'src', 'i18n');
  const locales = {};
  for (const locale of localeList) {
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

const checkEmptyValues = (item, locale, data, report) => {
  for (const [key, value] of Object.entries(data)) {
    if (typeof value === 'string' && value.trim().length === 0) {
      report(`${item.name}/${locale}：空值 ${key}`);
    }
  }
};

const compareLocale = ({ item, locale, source, data, report }) => {
  for (const key of Object.keys(source)) {
    if (!(key in data)) report(`${item.name}/${locale}：缺少 key ${key}`);
  }
  for (const key of Object.keys(data)) {
    if (!(key in source) && !DOC_KEY_PATTERN.test(key)) {
      report(`${item.name}/${locale}：多余 key ${key}`);
    }
  }
};

const checkAlignment = (item, localeList, locales, report) => {
  for (const locale of localeList) {
    const data = locales[locale];
    if (data) checkEmptyValues(item, locale, data, report);
  }
  const source = locales[localeList[0]];
  if (!source) return;
  for (const locale of localeList.slice(1)) {
    const data = locales[locale];
    if (data) compareLocale({ item, locale, source, data, report });
  }
};

const checkMeta = (item, localeList, locales, report) => {
  for (const locale of localeList) {
    const data = locales[locale];
    if (!data) continue;
    for (const key of ['meta.title', 'meta.description']) {
      if (!hasText(data, key)) report(`${item.name}/${locale}：缺少 ${key}`);
    }
  }
};

const checkExample = ({ item, file, localeList, locales, report }) => {
  const name = file.replace(/\.vue$/, '');
  const source = readIfExists(join(item.dir, 'examples', file));
  for (const locale of localeList.slice(1)) {
    if (!hasText(locales[locale] ?? {}, `examples.${name}`)) {
      report(`${item.name}/${locale}：缺少 examples.${name}`);
    }
  }
  if (!HAN.test(source)) return;
  for (const locale of localeList.slice(1)) {
    const translated = join(item.dir, 'examples', `${name}.${locale}.vue`);
    if (!existsSync(translated)) {
      report(`${item.name}：examples/${file} 含中文文案，缺少 ${name}.${locale}.vue`);
    } else if (locale === 'en-US' && HAN.test(readIfExists(translated))) {
      report(`${item.name}：examples/${name}.${locale}.vue 仍含中文文案`);
    }
  }
};

const checkExamples = (item, localeList, locales, report) => {
  const examplesDir = join(item.dir, 'examples');
  if (!existsSync(examplesDir)) return;
  for (const file of readdirSync(examplesDir)) {
    if (
      !file.endsWith('.vue') ||
      localeList.slice(1).some((locale) => file.endsWith(`.${locale}.vue`))
    ) {
      continue;
    }
    checkExample({ item, file, localeList, locales, report });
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
  const config = manifest.uilo?.i18n;
  if (config === false) return false;
  const i18nDir = join(item.dir, 'src', 'i18n');
  if (!existsSync(i18nDir)) {
    if (config !== undefined && config !== true) {
      report(`${item.name}：配置了 uilo.i18n 但缺少 src/i18n 目录`);
    }
    return false;
  }

  const localeList = resolveLocales(config, item.name, report);
  if (localeList.length === 0) return true;
  const locales = loadLocales(item, localeList, report);
  checkAlignment(item, localeList, locales, report);
  checkMeta(item, localeList, locales, report);
  checkExamples(item, localeList, locales, report);
  return true;
};

/**
 * 校验组件国际化配置：语言包 key 必须为扁平点分形式，语言之间 key 集合一致且无空值，
 * 默认要求 zh-CN/en-US，可通过 package.json 的 uilo.i18n 配置单语言或多语言，第一项为源语言。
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
