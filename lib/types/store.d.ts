/**
 * External store for the panel. Lives outside React so polling continues
 * while another panel tab is on screen, and `useSyncExternalStore` picks the
 * latest snapshot up the moment this panel mounts again.
 *
 * Budget hygiene: the tick interval is visible-aware (3× slower while the
 * panel column is hidden), rate-limit failures back off instead of hammering,
 * and errors are classified so the panel can tell the user what to DO.
 *
 * Preferences (picked repo, fold layout) persist to ~/.dsh-tui/gh-panel.json
 * via state.ts — the `repo:` config still outranks the picked repo.
 */
import { type Snapshot } from './gh.js';
export interface StoreConfig {
    intervalSec?: unknown;
    pollEnabled?: unknown;
    repo?: unknown;
    limit?: unknown;
}
export interface FoldState {
    pr: boolean;
    issue: boolean;
    disc: boolean;
    repo: boolean;
}
export interface RepoPick {
    name: string;
    pushedAt: string;
}
export declare class GhStore {
    snapshot: Snapshot;
    /** Whether the panel column currently shows this panel (drives tick gap). */
    visible: boolean;
    private listeners;
    private inflight;
    private backoffUntil;
    private lastRefreshAt;
    private stateRepo;
    private config;
    constructor(config: StoreConfig);
    /** Load persisted preferences before the first refresh (repo resolution). */
    prime(): Promise<void>;
    setVisible(v: boolean): void;
    subscribe: (listener: () => void) => (() => void);
    getSnapshot: () => Snapshot;
    private set;
    /** Fold toggle from the panel; persisted so the layout survives restarts. */
    toggleFold(key: keyof FoldState): void;
    /** Pick the repo section's target; persisted, and `repo:` config outranks it. */
    selectRepo(name: string | null): void;
    /** Picker candidates: the account's own repos, most recent push first. */
    repoCandidates(): Promise<RepoPick[]>;
    /** The section target: config override, then the picked repo, then cwd. */
    private resolveRepo;
    /** Called by the activation timer; gaps stretch 3× while the panel is hidden. */
    maybeTick(intervalSec: number): void;
    refresh(force?: boolean): Promise<void>;
}
//# sourceMappingURL=store.d.ts.map