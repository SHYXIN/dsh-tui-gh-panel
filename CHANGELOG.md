# Changelog

## [1.4.0] - 2026-11-30

### Added

- 仓库速览段新增 **Starred 子区**：GraphQL `viewer.starredRepositories` 拉取你 star 过的仓库（服务端按星标时间倒序），行首 `★`、紧随自有仓库之后；共用折叠（`fold.repos`，无新折叠键）、`f` 过滤、`(+n)` 变化标记与段窗口，段标题显示 `仓库 N ★M`。REST `user/starred` 在部分 API 部署上 404，故走与 Discussions 相同的 GraphQL 通路。
- Starred 归一化兼容 `starredRepositories` 边（`{ starredAt, node }`）与裸 node 两种形状，`visibility`/`isPrivate` 字段漂移一并防御（进快照单测）。

## [1.3.0] - 2026-11-28

### Added

- 仓库速览段（gh repo list 轻量版：名称/可见性/+Nd/跳转）
- 段标题常驻（空段标题内标 (空)，结构稳定可预期）
- 折叠键扩展到 1-5

### Changed

- 全部 panel 逻辑按统一设计语法重写（语义色板/行尾对齐/截断）


## [1.2.0] - 2026-11-28

### Added

- **Filter Mode** (`f`): live substring filter over the inbox rows (repo +
  title), `Esc` clears and exits, re-entering restores the last filter word;
  ↑↓/Enter keep working on the filtered list. Discussions and the repo
  section are never filtered.
- Section folding returns with safe addressing: click the section header or
  press `1`-`4` to toggle PR / Issue / Discussions / repo, `a` to collapse
  all / expand all. Folded sections yield their row budget; the layout is
  persisted in `~/.dsh-tui/gh-panel.json`.
- Row tail alignment: every inbox row shows `+Nd` (days since last activity),
  and titles truncate cleanly inside their own box so the trailing badges,
  comment counts and aging stamps never shear mid-glyph.
- Repo picker upgrades: 30 candidates with **type-to-filter**, and the repo
  section header opens `github.com/{owner}/{name}` on click (`↗`).

### Changed

- **No polling.** Refresh happens at activation and on `R` only — the panel
  is a quiet mirror the user drives. `intervalSec` / `pollEnabled` config
  keys are removed.
- Selection highlight is a full-row accent instead of a cursor-only marker.
- Semantic color palette (`semantics.ts`): one color, one meaning — cyan is
  "changed since last visit" only, green/red/yellow are states only, section
  headers are bold white.
- Punctuation unified to half-width in range hints.

### Fixed

- `←`/`→` folding removed: a folded section was unreachable from the
  keyboard, so it could never be unfolded again.

## [1.1.0] - 2026-11-28

### Added

- Per-section scrolling: the selection walks every row and each section's
  window follows it, with range hints in section headers (`（5-12/33）`).
- Section folding: click a section header (or `←`/`→` while focused) to fold
  it; folded sections yield their row budget to the others.
- Mouse wheel support: one notch moves the selection by one row.

### Fixed

- Keyboard selection is clamped to rendered rows — the cursor no longer
  vanishes past the panel bottom edge.
- cordis access control: services are declared via the `inject` export, and
  polling uses a plain timer, so activation survives the host's guard.

## [1.0.0] - 2026-11-28

### Added

- Initial release: read-only GitHub inbox side panel for dsh-TUI.
- Global inbox of open PRs/issues assigned to, authored by, or mentioning you
  (`[a]`/`[@]`/`[m]` tags).
- Current-repo section: open PRs with check-state glyphs and a default-branch
  CI run summary, auto-detected from `remote.origin.url`.
- Data layer powered entirely by the `gh` CLI (no tokens pass through the
  plugin), with defensive normalization against gh JSON shape drift.
