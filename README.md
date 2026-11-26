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

- 组件校验项：`AGENTS.md`、`src/i18n/en-US.json`、`tests`、中文示例必须有 `.en-US.vue`。
- `--root` 指定仓库根，默认当前目录。
