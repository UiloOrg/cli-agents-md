import { defineUiloConfig } from '@uilo/config/docs';
import { defineRulesConfig } from '@uilo/config/rules';

export default defineUiloConfig({
  rules: defineRulesConfig({
    always: ['core/规则体系', 'core/架构与仓库', 'core/代码规范'],
    resident: [],
  }),
  cli: {
    i18n: {
      source: 'zh-CN',
      default: 'en-US',
      locales: ['zh-CN', 'en-US'],
      dir: 'locales',
    },
  },
  docs: {
    package: {
      title: { 'zh-CN': '规则校验工具', 'en-US': 'Rules CLI' },
      summary: {
        'zh-CN': '校验规则文件、组件结构、国际化与规则索引，并同步子仓规则。',
        'en-US':
          'Validates rule files, component structure, i18n and rule indexes, and syncs sub-repository rules.',
      },
      whenToUse: {
        'zh-CN': '提交前或 CI 中检查规范，以及同步规则索引时使用。',
        'en-US': 'Use before commits or in CI to check conventions and sync rule indexes.',
      },
      kind: 'cli',
      name: '@uilo/cli-rules',
      slug: 'cli-rules',
      siteId: 'cli',
      sitePath: 'cli/cli-rules',
      category: { 'zh-CN': '命令行', 'en-US': 'CLI' },
    },
  },
});
