/**
 * The side panel itself. Renders two sections: the global inbox (open
 * PRs/issues assigned to or mentioning the logged-in account) and the current
 * workspace repo (open PRs with a check glyph + a default-branch CI line).
 *
 * Interaction contract follows the dsh-tui side-panel props: `host.onKey`
 * while focused, `onClick` per row. Rendering never throws — a missing `ui`
 * primitive or an absent store field degrades to a plain text line, because
 * the host disables a panel after three consecutive crashes.
 */
import type { GhStore } from './store.js';
export interface PanelDeps {
    store: GhStore;
    openUrl: (url: string) => void;
    refresh: () => void;
}
export declare function createPanel(deps: PanelDeps): (props: any) => any;
//# sourceMappingURL=panel.d.ts.map