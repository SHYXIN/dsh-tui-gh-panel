# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
