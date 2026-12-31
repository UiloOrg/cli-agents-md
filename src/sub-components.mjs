import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const KIT_PACKAGES = 'packages/kit/packages';
const SPEC_FILES = [
  'docs/agents.custom/frontend/subcomponent-passthrough.md',
  'docs/agents/frontend/subcomponent-passthrough.md',
];

/** 重复实例或装饰元素不适用单实例透传；key 为「外层组件|内部组件」。 */
export const DEFAULT_EXEMPTIONS = new Map([
  ['UInput|UIcon', '输入框装饰图标，多实例'],
  ['UInputNumber|UIcon', '数字输入框步进图标，多实例'],
  ['UMenu|UIcon', '菜单项图标，随数据重复'],
  ['UCarousel|UImage', '每个轮播项一张图片，重复实例'],
  ['UTable|UCheckbox', '表头与每行复选框，重复实例'],
  ['UTree|UCheckbox', '每个树节点复选框，重复实例'],
]);

const toKey = (name) => name.replace(/^U/, '').replace(/^./, (char) => char.toLowerCase());

const readIfExists = (file) => {
  try {
    return readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

const collectFiles = (dir, extensions) => {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = [];
  for (const entry of entries) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) files.push(...collectFiles(full, extensions));
    else if (extensions.some((extension) => entry.name.endsWith(extension))) files.push(full);
  }
  return files;
};

const templateOf = (source) => source.match(/<template>([\s\S]*?)<\/template>/)?.[1] ?? '';

const tagsOf = (template) =>
  new Set([...template.matchAll(/<(U[A-Z][A-Za-z0-9]*)\b/g)].map((match) => match[1]));

const importedTagsOf = (source) => {
  const tags = new Set();
  for (const match of source.matchAll(
    /import\s+(?!type\b)\{([^}]+)\}\s+from\s+['"]@uilo\/kit-[^'"]+['"]/g,
  )) {
    for (const part of match[1].split(',')) {
      const name = part.trim().split(/\s+as\s+/)[0];
      if (/^U[A-Z]/.test(name)) tags.add(name);
    }
  }
  return tags;
};

const hasUiloComponent = (dir) => {
  const manifest = readIfExists(join(dir, 'package.json'));
  if (!manifest) return null;
  try {
    const meta = JSON.parse(manifest);
    return typeof meta.uilo?.name === 'string' ? meta.uilo.name : null;
  } catch {
    return null;
  }
};

const collectPackage = (dir, name) => {
  const files = collectFiles(join(dir, 'src'), ['.vue']).map((file) => {
    const source = readIfExists(file);
    const imported = importedTagsOf(source);
    const used = tagsOf(templateOf(source));
    return {
      file,
      source,
      tags: [...used].filter((tag) => imported.has(tag)),
    };
  });
  return { name, dir, files };
};

const KIT_CATEGORIES = [
  'basic',
  'form',
  'feedback',
  'layout',
  'navigation',
  'overlay',
  'data',
  'commons',
  'hooks',
  'functions',
];

const kitPackagesBase = (root) => {
  const nested = join(root, KIT_PACKAGES);
  if (existsSync(nested)) return nested;
  const direct = join(root, 'packages');
  if (!existsSync(direct)) return null;
  const hasCategory = KIT_CATEGORIES.some((category) => existsSync(join(direct, category)));
  return hasCategory ? direct : null;
};

/** 仓库模式：扫描 kit 下所有组件包；组件模式：只扫描传入目录。 */
export const scanComponents = (root, component = false) => {
  const base = component ? null : kitPackagesBase(root);
  if (!base) {
    const name = hasUiloComponent(root);
    return name ? [collectPackage(root, name)] : [];
  }
  const packages = [];
  for (const category of readdirSync(base, { withFileTypes: true })) {
    if (!category.isDirectory()) continue;
    const categoryDir = join(base, category.name);
    for (const dir of readdirSync(categoryDir, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const packageDir = join(categoryDir, dir.name);
      const name = hasUiloComponent(packageDir);
      if (name) packages.push(collectPackage(packageDir, name));
    }
  }
  return packages;
};

const parseSpecRows = (text) => {
  const rows = [];
  let inTable = false;
  for (const line of text.split('\n')) {
    if (/^\|\s*外层组件\s*\|/.test(line)) {
      inTable = true;
      continue;
    }
    if (!inTable) continue;
    if (!line.startsWith('|')) break;
    if (/^\|\s*-/.test(line)) continue;
    const cells = line
      .slice(1, -1)
      .split('|')
      .map((cell) => cell.trim());
    for (const match of (cells[0] ?? '').matchAll(/`(U[A-Z][A-Za-z0-9]*)`/g)) {
      rows.push({ name: match[1], status: cells[2] ?? '' });
    }
  }
  return rows;
};

/**
 * 校验复合组件的 subComponents 实现、测试与文档。
 * @param {object} options
 * @param {string} options.root 仓库根或组件目录
 * @param {boolean} options.component 是否组件独立开发模式
 * @param {boolean} options.requireSpec 是否要求规范清单（仓库模式）
 * @param {(message: string) => void} options.report 失败回调
 * @param {Map<string, string>} options.exemptions 豁免清单
 */
const collectFromFile = (state, item, file) => {
  for (const tag of file.tags) {
    if (tag === item.name || (state.known.size > 1 && !state.known.has(tag))) continue;
    const key = `${item.name}|${tag}`;
    if (state.exemptions.has(key) || state.composites.has(key)) continue;
    state.composites.set(key, { ...item, inner: tag });
  }
};

const collectComposites = (packages, exemptions) => {
  const state = {
    known: new Set(packages.map((item) => item.name)),
    exemptions,
    composites: new Map(),
  };
  for (const item of packages) {
    for (const file of item.files) collectFromFile(state, item, file);
  }
  return state.composites;
};

const checkExemptions = (report, statusOf, exemptions) => {
  for (const [key, reason] of exemptions) {
    const [outer] = key.split('|');
    const status = statusOf(outer);
    if (!status) report(`规范适用范围表缺少豁免组件 ${outer}`);
    else if (status.startsWith('已实现')) {
      report(`豁免项 ${key} 已标记为已实现，请从豁免清单移除（原因：${reason}）`);
    }
  }
};

/**
 * 校验复合组件的 subComponents 实现、测试与文档。
 * @param {object} options
 * @param {string} options.root 仓库根或组件目录
 * @param {boolean} options.component 是否组件独立开发模式
 * @param {boolean} options.requireSpec 是否要求规范清单（仓库模式）
 * @param {(message: string) => void} options.report 失败回调
 * @param {Map<string, string>} options.exemptions 豁免清单
 */
export const checkSubComponents = ({
  root,
  component = false,
  requireSpec = !component,
  report = () => undefined,
  exemptions = DEFAULT_EXEMPTIONS,
} = {}) => {
  const composites = collectComposites(scanComponents(root, component), exemptions);
  const spec = requireSpec
    ? SPEC_FILES.map((file) => readIfExists(join(root, file)))
        .filter(Boolean)
        .join('\n')
    : '';
  if (requireSpec && !spec) report(`缺少规范文件：${SPEC_FILES[1]}`);
  const statusOf = (name) => parseSpecRows(spec).find((row) => row.name === name)?.status;

  for (const composite of composites.values()) {
    checkComposite(composite, { report, statusOf, requireSpec });
  }
  if (requireSpec) checkExemptions(report, statusOf, exemptions);

  return composites.size;
};

const checkComposite = (composite, { report, statusOf, requireSpec }) => {
  const source = composite.files.map((file) => file.source).join('\n');
  const label = `${composite.name} → ${composite.inner}（${relative(composite.dir, composite.files[0]?.file ?? composite.dir)}）`;
  const key = toKey(composite.inner);

  if (!/export\s+interface\s+SubComponents\b/.test(source)) {
    report(`${label}：缺少 SubComponents 类型`);
  }
  if (!/subComponents\?:\s*SubComponents\b/.test(source)) {
    report(`${label}：Props 缺少 subComponents 字段`);
  }
  if (!/mergeSubProps\s*\(/.test(source)) {
    report(`${label}：未用 mergeSubProps 合并内部 props`);
  }
  if (!/defineExpose\s*\(/.test(source) || !/subComponents\s*:/.test(source)) {
    report(`${label}：defineExpose 未暴露 subComponents`);
  }
  if (!new RegExp(`subComponents\\??\\.${key}\\b`).test(source)) {
    report(`${label}：未引用 subComponents.${key}`);
  }

  const tests = collectFiles(join(composite.dir, 'tests'), ['.ts', '.tsx', '.js', '.mjs'])
    .map((file) => readIfExists(file))
    .join('\n');
  if (!tests.includes('subComponents')) report(`${label}：缺少 subComponents 测试用例`);
  if (!tests.includes(key)) report(`${label}：测试未覆盖 ${key} 配置`);

  const readme = readIfExists(join(composite.dir, 'README.zh-CN.md'));
  if (!readme.includes('subComponents?')) {
    report(`${label}：README.zh-CN.md 缺少 subComponents 属性（先跑 pnpm docs:gen）`);
  }
  if (!readme.includes('### 实例方法')) {
    report(`${label}：README.zh-CN.md 缺少实例方法区块（先跑 pnpm docs:gen）`);
  }

  if (requireSpec) {
    const status = statusOf(composite.name);
    if (!status) report(`规范适用范围表缺少 ${composite.name}`);
    else if (!status.startsWith('已实现')) {
      report(`规范适用范围表中 ${composite.name} 状态应为「已实现」，实际为「${status}」`);
    }
  }
};
