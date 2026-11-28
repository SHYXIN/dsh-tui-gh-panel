/**
 * The side panel itself. Three windowed sections: inbox PRs, inbox issues,
 * and the current workspace repo (open PRs with a check glyph + a
 * default-branch CI line). Long lists scroll: the selection moves through
 * every row and each section's window follows it.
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
}
export declare function createPanel(deps: PanelDeps): (props: any) => any;
//# sourceMappingURL=panel.d.ts.map