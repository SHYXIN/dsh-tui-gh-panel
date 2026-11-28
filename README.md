# dsh-tui-gh-panel

dsh-TUI 的 GitHub 收件侧栏面板：`Ctrl+B` 打开侧栏后出现「⎇ GitHub」胶囊，收两块内容——

- **收件箱**：全 GitHub 范围内与你相关的 open PR / issue，**PR 与 Issue 分两组展示**——分配给你（`[a]`）、你发起的（`[@]`）、提及你的（`[m]`）。
- **当前仓库**：从工作区 `remote.origin.url` 自动识别的仓库（可用 `repo` 配置覆盖）的 open PR 列表（每条带 check 状态 glyph `✓`/`✗`/`●`）+ 默认分支最近 CI 运行摘要。
- **滚动与折叠**：列表超过面板高度时按段滚动（选择走到哪，窗口跟到哪），段落标题显示当前区间（如 `（5-12/33）`）；鼠标滚轮每格走一行；点段标题或 `←`/`→` 折叠/展开该段（收起的段把行预算让给其他段）。

**只读**：不评论、不合并、不改任何远端状态。条目点击或 `Enter` 用系统浏览器打开。

数据全部来自 **gh CLI**（JSON 输出）——复用你已有的 `gh` 登录态，token 不经过插件。

## 要求

- dsh-TUI（带侧栏面板接缝的版本，`ctx.tuiPanels`）
- [gh CLI](https://cli.github.com/) 已安装且已登录（`gh auth status` 可查）
- 当前工作目录是 git checkout 时才能自动识别「当前仓库」

## 安装

```sh
dsh plugin --profile dsh-tui add dsh-tui-gh-panel
```

开发模式（本地 checkout）：

```sh
dsh plugin --profile dsh-tui add link:$PWD
```

## 配置

在 profile 的 `cordis.patch.yml` 里按 id 调整（row patch 会整体替换 `config`，需写全要保留的键）：

```yaml
- id: gh-panel
  config:
    intervalSec: 60    # 轮询间隔（下限 15s）
    pollEnabled: true  # false 时只在打开面板 / 按 R 时刷新
    repo: ''           # 强制指定 owner/name，覆盖自动识别
    limit: 30          # 每个搜索桶的最大行数（收件箱上限 50，仓库 PR 上限 20）
```

## 键位（面板聚焦时）

| 键 | 动作 |
| --- | --- |
| `↑` / `↓` | 移动选择 |
| `Enter` | 系统浏览器打开选中条目 |
| `R` | 立即刷新 |

## 已知限制（v1 范围外）

- GitLab / MR：二期再议（见 `DESIGN.md` 二期备忘）。
- `repo:` 过滤输入、compact 行渲染槽：二期。
- 侧栏整列不可选中复制（宿主 `noSelect`）——面板内复制链接待宿主「复制能力位」开放。
- 面板接缝目前为**实验性**（dsh-std / TUI Profile 演进可能调整）。

## 开发

```sh
pnpm install
pnpm build          # tsc → lib/types/
pnpm test           # node --test（数据归一化快照）
pnpm check:manifest # dsh-plugin.json 校验
```

设计共识与接缝记录见 [DESIGN.md](./DESIGN.md)。参考实现致谢 [dsh-tui-workspace-sidebar](https://github.com/Ding-Kyoma/dsh-tui-workspace-sidebar)。

## License

MIT
