/**
 * External store for the panel. Lives outside React so polling continues
 * while another panel tab is on screen, and `useSyncExternalStore` picks the
 * latest snapshot up the moment this panel mounts again.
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
    private listeners;
    private inflight;
    private config;
    constructor(config: StoreConfig);
    subscribe: (listener: () => void) => (() => void);
    getSnapshot: () => Snapshot;
    private set;
    refresh(): Promise<void>;
}
//# sourceMappingURL=store.d.ts.map