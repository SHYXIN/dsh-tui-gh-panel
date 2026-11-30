# CONTEXT

术语定义见 [GLOSSARY.md](./GLOSSARY.md)；本文只记术语之间的关系、边界场景与歧义裁决。

## Relationships

- **Filter Mode** 作用于收件箱两段（PR / Issue）与**仓库速览段**（自有仓库 + Starred 子区，按 nameWithOwner 匹配）；**Discussions** 段不参与过滤——过滤词是「聚焦在途工作」的意图，不是全面板搜索。
- **Fold** 把折叠段的行预算让给未折叠段；折叠段标题保留计数与 `(+n)` 变化数，所以**折叠不吞信号**——头部 `✗n` 红色汇总在任何折叠/滚动状态下都活着。仓库速览段的 Starred 子区与自有仓库共用 `fold.repos`：折叠即整段收起。
- **State File**（`~/.dsh-tui/gh-panel.json`）只存 fold 布局偏好；`repo:` 配置仍可覆盖一切取数目标。
- **Manual Refresh** 是唯一刷新时机（激活 + `R`）；**Filter Mode** 的过滤结果在刷新后仍然生效（过滤是渲染层的客户端逻辑，与取数无关）。
- **Seen Set** 以 URL+updatedAt 为键：**URL 锚定的选择**与变化标记共用同一套身份键——刷新重排后光标跟条目走，不跟行号走。

## Example dialogue

> 用户：仓库速览里那几行前面带 ★ 的是什么？
> 面板：Starred 子区——你 star 过的仓库，按星标时间倒序排在自有仓库后面，与自有仓库共用折叠、过滤和 `(+n)` 变化标记。

## Flagged ambiguities

- 「过滤」vs「搜索」：会话中混用过；裁决 = Filter Mode 严格指本地子串过滤，任何对 GitHub 的远端检索一律称「搜索」（当前版本不存在）。
- 「等了几天」的锚点：收件箱行的 `+Nd` 锚定 `updatedAt`（最近一次动静），不是 createdAt——maintainer 刚回复过的 PR 天数会归零重计，这正是想要的语义。
- Starred 行的 `+Nd` 锚定 `starredAt`（你标星的时间），不是仓库活动时间——速览想回答的是「我什么时候收藏的」。
