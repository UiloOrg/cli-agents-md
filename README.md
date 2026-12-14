# @uilo/cli-rules

Uilo 规则与组件结构校验 CLI，提供 `uilo-rules` 命令。规则域与配置正文在 `@uilo/config/rules`，本包只负责读取与校验。

## 使用

```bash
uilo-rules check
uilo-rules check --components basic,form,feedback,layout,navigation,overlay,data
uilo-rules check-sub-components --root .
uilo-rules check-i18n --root .
```

- 默认校验 `zh-CN`/`en-US`；`package.json` 的 `uilo.i18n` 可配置单语言或多语言（数组第一项固定为源语言 `zh-CN`），`false` 跳过。
- `--root` 指定仓库根，默认当前目录。

## 配置

```js
import { component } from '@uilo/config/rules';

export default component;
```
