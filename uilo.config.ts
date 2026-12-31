import { defineUiloConfig } from '@uilo/config/docs';
import { defineRulesConfig } from '@uilo/config/rules';

export default defineUiloConfig({
  rules: defineRulesConfig({
    always: ['core/document-system', 'engineering/architecture', 'engineering/code-style'],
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
      title: { 'zh-CN': 'AGENTS.md Builder', 'en-US': 'AGENTS.md Builder' },
      summary: {
        'zh-CN':
          '按配置的文档源构建 AGENTS.md / CLAUDE.md 规则文档（inline 正文、必读门禁、规则按需索引、非规则文档从属指针与独立生成索引），并提供规则与组件结构校验。',
        'en-US':
          'Builds AGENTS.md / CLAUDE.md rule documents from configured document sources (inline bodies, required-reading gate, rule on-demand index, subordinate pointers for non-rule documents and separate generated indexes) and provides rule and component structure checks.',
      },
      whenToUse: {
        'zh-CN':
          '生成规则文档、接入公共规则主题或接入已有项目、分层管理参考/手册/记录文档、接入已有 Skill 或其他文档目录、同步子仓索引，或在提交前 / CI 中检查规范时使用。',
        'en-US':
          'Use to build rule documents, adopt public rule themes or onboard an existing project, manage reference/runbook/record documents by layer, index existing Skill or document directories, sync sub-repository indexes, or check conventions before commits or in CI.',
      },
      kind: 'cli',
      name: '@uilo/cli-agents-md',
      slug: 'cli-agents-md',
      readmeApi: 'collapsible',
      siteId: 'cli',
      sitePath: 'cli/cli-agents-md',
      category: { 'zh-CN': '命令行', 'en-US': 'CLI' },
    },
  },
});
