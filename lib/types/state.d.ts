/**
 * Persistent convenience state (`~/.dsh-tui/gh-panel.json`): the picked repo
 * and the per-section fold layout. Anything here is a preference, never a
 * credential — failures degrade silently because a preference file must not
 * break activation.
 */
export interface GhPanelState {
    repo?: string | null;
    fold?: {
        pr: boolean;
        issue: boolean;
        disc: boolean;
        repo: boolean;
        repos: boolean;
    };
}
export declare function stateFilePath(): string;
export declare function loadState(): Promise<GhPanelState>;
export declare function saveState(partial: GhPanelState): Promise<void>;
//# sourceMappingURL=state.d.ts.map