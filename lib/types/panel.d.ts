/**
 * The side panel itself. Four windowed, foldable sections: inbox PRs, inbox
 * issues, Discussions involving you, and the current workspace repo (open
 * PRs with a check glyph + a default-branch CI line). Long lists scroll per
 * section; a section header click (or ←/→) folds/unfolds it, and folded
 * sections give their row budget back to the others.
 *
 * Repo picking: when no repo is known (or on `S`), the panel switches to an
 * in-place picker listing the account's recently pushed repos; the choice
 * persists to the state file.
 *
 * Interaction contract follows the dsh-tui side-panel props: `host.onKey`
 * while focused, `onClick` / `onWheel` per row. Rendering never throws — a
 * missing `ui` primitive or an absent store field degrades to a plain text
 * line, because the host disables a panel after three consecutive crashes.
 */
import type { GhStore } from './store.js';
export interface PanelDeps {
    store: GhStore;
    openUrl: (url: string) => void;
    refresh: () => void;
    /** Panel-column visibility, so polling can slow down while hidden. */
    setVisible?: (v: boolean) => void;
}
export declare function createPanel(deps: PanelDeps): (props: any) => any;
//# sourceMappingURL=panel.d.ts.map