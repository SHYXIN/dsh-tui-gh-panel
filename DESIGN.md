# dsh-tui-gh-panel — 设计共识（2026-11-28）

经 `/grill-one` 逐轮敲定的 v1 设计共识，作为实现与验收的单一真相源。

## 共识决策表

| # | 决策点 | 结论 |
| --- | --- | --- |
| 1 | 内容 | **收件箱**（open PR/issue：assigned / authored / mentioned，全局）+ **当前仓库**（open PR 列表 + 默认分支 CI 摘要）；**只读**，动作 = 打开浏览器 / （二期再议复制链接）。注：最初共识只有 assigned/mentioned，2026-11-28 真机冒烟发现实际账号的 PR 均未自设 assignee（收件箱恒空），故补 authored 桶（`--author @me`） |
| 2 | 载体 | **独立 DSH 插件**（官方 `plugin-template` 起步 + `ctx.tuiPanels` 接缝注册侧栏面板），不 fork dsh-TUI 核心；完成后 PR 进 [dsh-tui-ecosystem 收录列表](https://github.com/dsh-tui-ecosystem/dsh-tui-ecosystem) |
| 3 | 数据源 | **gh CLI** 复用用户登录态（token 不经过插件）；GitLab 二期再议 |
| 4 | 范围 | 收件箱**全局**拉取（`gh search prs/issues --assignee @me` + `--mentioned @me`）+ `repo:` 过滤（二期）；当前仓库从工作区 `remote.origin.url` 自动识别，`repo` 配置可覆盖，识别不到显示引导文案 |
| 5 | 刷新 | 面板打开即刷 + **60s 轮询**（`intervalSec` 可调、`pollEnabled` 可关）+ 面板聚焦时按 **R** 手动刷 |
| 6 | 验收 | 见下「v1 验收清单」 |
| 7 | 归属 | `SHYXIN/dsh-tui-gh-panel`（自有仓库，MIT）；包名 `dsh-tui-gh-panel`（非 org scope） |

查重结论（2026-11-28）：生态收录列表 + npm 全量 + GitHub 搜索均**无同类**（GitHub/GitLab PR/CI 侧栏为功能空位）；形态近亲 [`dsh-tui-workspace-sidebar`](https://github.com/Ding-Kyoma/dsh-tui-workspace-sidebar)（会话收件箱）已验证 side-panel 注册路径，本实现参考其 props/交互约定。

## 技术接缝（docs/plugins.md §18，实验性）

- 注册：`ctx.tuiPanels.register({ apiVersion: 1, id, title, icon?, component })`；宿主自动加 `<manifestId>:` 前缀 → 面板身份 `gh-panel:inbox`；每插件 ≤4 个面板。
- 面板组件 props：`{ React, ui, host, width, height, focused, visible }`；渲染用 `React.createElement` + `ui.Box` / `ui.Text`。
- 键盘：`host.onKey(handler)` 返回退订函数；`event.key.upArrow/downArrow/return` + `event.input`（字符）+ `event.preventDefault()`。
- 指针：元素支持 `onClick` / `onWheel` / hover。
- 约束：侧栏 `noSelect`（不可选中复制）；`sendToChat` 未授权；面板连续崩溃 3 次本会话禁用 → 渲染永不抛异常、数据缺失一律降级文案。
- fail-open：`tuiPanels` / `gh` CLI / git 任一缺席都降级提示，不阻断插件激活（与 workspace-sidebar 同哲学）。

## v1 验收清单

1. 插件可被 dsh-TUI 加载，`Ctrl+B` 面板列出现「GitHub」胶囊，可聚焦。
2. 收件箱板块：列出 assigned/mentioned 的 open PR/issue（标题、仓库#号、类型、a/m 原因标），点击/回车系统浏览器打开。
3. 当前仓库板块：自动识别 `remote.origin.url`（`repo` 配置可覆盖），显示 open PR（含 check 状态 glyph ✓/✗/●）+ 默认分支最近 workflow 运行摘要；识别不到显示设置引导。
4. 刷新：激活即刷、60s 轮询（可配可关）、聚焦时 `R` 手刷；全部数据来自 `gh`（JSON），错误行内提示。
5. `tsc` 构建 + `scripts/check-manifest.mjs` 通过；快照单测覆盖数据归一化（repository/checks 形状防御）。
6. README 含安装、配置、卸载、已知限制。
7. 明确不做（记入 README）：GitLab（二期）、任何写操作、评论正文渲染、面板内复制。

## 二期备忘（2026-11-28 grilling 后改写）

- **GitLab / MR：独立新项目 `dsh-tui-gitlab-panel`**（Q2-A 决议）。不并入 gh-panel：安全叙事（gh CLI 单通路）不被 GitLab 的 PAT/实例配置稀释，名实一致，版本节奏独立；框架从本项目**复制改造**，不做共享抽象库（面板接缝 v1alpha1 阶段抽象 = 双倍 breaking 面积）。前置：`winget install glab` + 登录实例（gitlab.com 或自建，待定）。
- **repo: 过滤输入：已交付 v1.3**（Filter Mode：`f` 进入、实时子串、只过滤收件箱、Esc 清空、重进恢复）。
- **compact 行渲染槽：等宿主**。docs/plugins.md 明说本阶段 compact 仅校验 descriptor、不挂载渲染——插件侧无解，宿主开放后再评估。
- **面板内复制链接：等宿主**。侧栏整列 noSelect，「复制能力位」宿主另议。
- **接缝实验性**：非待办；以 README 兼容矩阵跟随宿主版本冒烟。

## 增量共识（2026-11-30）

- **Starred 子区（v1.4.0）**：仓库速览段内新增 starred 行组——GraphQL `viewer.starredRepositories`（`orderBy STARRED_AT DESC`，单页 `first≤100`，与 Discussions 同通路；REST `user/starred` 在部分部署上 404，弃用）按星标时间倒序，行首 `★`（dimColor，不占语义色预算），紧随自有仓库之后；与自有仓库共用 `fold.repos`（无新折叠键、`1`-`4` 键位不变）、`f` 过滤、`(+n)` 变化标记与段窗口，段标题计 `仓库 N ★M`。不做成第五段：收件箱语义（在途工作）不该被收藏稀释。已知限制：仅最近 100 个 star，无翻页。

## 术语与关系

领域词汇与关系记录见 [GLOSSARY.md](./GLOSSARY.md) 与 [CONTEXT.md](./CONTEXT.md)（Filter Mode / Fold / Repo Picker / Seen Set 等的边界与优先级链）。