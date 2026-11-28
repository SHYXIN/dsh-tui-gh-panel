# CONTEXT

术语定义见 [GLOSSARY.md](./GLOSSARY.md)；本文只记术语之间的关系、边界场景与歧义裁决。

## Relationships

- **Filter Mode** 只作用于收件箱两段（PR / Issue）；**Discussions** 与**当前仓库**段不参与过滤——过滤词是「聚焦在途工作」的意图，不是全面板搜索。
- **Fold** 把折叠段的行预算让给未折叠段；折叠段标题保留计数与 `(+n)` 变化数，所以**折叠不吞信号**——头部 `✗n` 红色汇总在任何折叠/滚动状态下都活着。
- **Repo Picker** 选中的仓库持久化于状态文件；优先级链：`repo:` 配置 > **Repo Picker** > cwd 的 `remote.origin.url` 自动识别。配置永远赢，Picker 是无配置时的兜底。
- **Manual Refresh** 是唯一刷新时机（激活 + `R`）；**Filter Mode** 的过滤结果在刷新后仍然生效（过滤是渲染层的客户端逻辑，与取数无关）。
- **Seen Set** 以 URL+updatedAt 为键：**URL 锚定的选择**与变化标记共用同一套身份键——刷新重排后光标跟条目走，不跟行号走。

## Example dialogue

> 用户：我过滤了 `mini`，为什么 Discussions 还显示别的仓库？
> 面板：Filter Mode 只作用于收件箱两段——这是它的边界。要全面板聚焦某个仓库，用 `S` 选仓（Repo Picker），那是另一条关系。

## Flagged ambiguities

- 「过滤」vs「搜索」：会话中混用过；裁决 = Filter Mode 严格指本地子串过滤，任何对 GitHub 的远端检索一律称「搜索」（当前版本不存在）。
- 「等了几天」的锚点：`+Nd` 锚定 `updatedAt`（最近一次动静），不是 createdAt——maintainer 刚回复过的 PR 天数会归零重计，这正是想要的语义。
