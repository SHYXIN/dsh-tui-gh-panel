# dsh-tui-gh-panel — local rules

- `DESIGN.md` 是设计共识的单一真相源；改动行为前先对齐它，v1 范围外的东西（GitLab、写操作、面板内复制）不要顺手加。
- ESM 契约保持模板口径：`.js` import 后缀、`name`/`Config`/`apply` 三个导出、无 default export、构建产物 `lib/types/`。
- fail-open 是硬规则：`ctx.tuiPanels` / `gh` / `git` 任一缺席都降级为提示文案，不允许激活失败；渲染函数永不抛异常（宿主连续崩溃 3 次会禁用面板）。
- 所有 gh JSON 解析走防御性归一化（形状跨版本漂移），新增字段同样处理并进 `test/`。
- 不在无明确用户请求时 commit、tag 或 publish。
