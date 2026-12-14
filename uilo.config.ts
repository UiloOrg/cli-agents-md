import { defineUiloConfig } from '@uilo/config/docs';

export default defineUiloConfig({
  docs: {
    package: {
      kind: 'cli',
      name: '@uilo/cli-rules',
      slug: 'cli-rules',
      siteId: 'cli',
      sitePath: 'cli/cli-rules',
      category: { 'zh-CN': '命令行', 'en-US': 'CLI' },
    },
  },
});
