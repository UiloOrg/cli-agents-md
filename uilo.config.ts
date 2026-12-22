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
      title: { 'zh-CN': '规则文档构建器', 'en-US': 'Rules Builder' },
      summary: {
        'zh-CN':
          '按配置构建 AGENTS.md / CLAUDE.md 规则文档（分组规则索引、可选 skills glob 分组 Skill 索引与本地绝对基准目录），并提供规则与组件结构校验。',
        'en-US':
          'Builds AGENTS.md / CLAUDE.md rule documents from config (grouped rule indexes, optional skills glob-groups Skill indexes and local absolute base directories) and provides rule and component structure checks.',
      },
      whenToUse: {
        'zh-CN':
          '生成规则文档、接入已有 skills 目录、同步子仓索引，或在提交前 / CI 中检查规范时使用。',
        'en-US':
          'Use to build rule documents, index an existing skills directory, sync sub-repository indexes, or check conventions before commits or in CI.',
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
