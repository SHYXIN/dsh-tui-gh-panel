/**
 * External store for the panel. Lives outside React so polling continues
 * while another panel tab is on screen, and `useSyncExternalStore` picks the
 * latest snapshot up the moment this panel mounts again.
 *
 * Budget hygiene: the tick interval is visible-aware (3× slower while the
 * panel column is hidden), rate-limit failures back off instead of hammering,
 * and errors are classified so the panel can tell the user what to DO.
 */
import { type Snapshot } from './gh.js';
export interface StoreConfig {
    intervalSec?: unknown;
    pollEnabled?: unknown;
    repo?: unknown;
    limit?: unknown;
}
export declare class GhStore {
    snapshot: Snapshot;
    /** Whether the panel column currently shows this panel (drives tick gap). */
    visible: boolean;
    private listeners;
    private inflight;
    private backoffUntil;
    private lastRefreshAt;
    private config;
    constructor(config: StoreConfig);
    setVisible(v: boolean): void;
    subscribe: (listener: () => void) => (() => void);
    getSnapshot: () => Snapshot;
    private set;
    /** Called by the activation timer; gaps stretch 3× while the panel is hidden. */
    maybeTick(intervalSec: number): void;
    refresh(force?: boolean): Promise<void>;
}
//# sourceMappingURL=store.d.ts.map