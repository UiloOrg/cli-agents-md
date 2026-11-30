# @uilo/cli-rules

Uilo 规则与组件结构校验，替代各仓重复的 `scripts/rules-check.mjs`。

## 使用

```bash
# 通用：AGENTS.md 引用、规则 submodule 与 subComponents（组件根目录自动启用）
uilo-rules check

# 聚合仓：额外校验分类目录下的组件结构
uilo-rules check --components basic,form,feedback,layout,navigation,overlay,data

# 单独检查复合组件透传（仓库根或任意组件目录）
uilo-rules check-sub-components --root .
uilo-rules check-sub-components --component packages/kit/packages/overlay/image-viewer

# 检查组件国际化配置（未配置 src/i18n 或 uilo.i18n=false 时跳过）
uilo-rules check-i18n --root .
uilo-rules check-i18n --component packages/kit/packages/data/carousel
```

- 默认校验 `zh-CN`/`en-US`；`package.json` 的 `uilo.i18n` 可配置单语言或多语言（数组第一项固定为源语言 `zh-CN`），`false` 跳过。
- 组件校验项：扁平点分 key、`meta`、配置语言的语言包与示例文件、非源语言覆盖源语言 key 且无空值；非源语言允许多 `props/slots/events/examples` 文档 key。
- `--root` 指定仓库根，默认当前目录。
