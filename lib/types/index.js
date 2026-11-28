/**
 * gh-panel — a read-only GitHub inbox side panel for dsh-TUI.
 *
 * Activation is feature-detected and fail-open: no `ctx.inject`, no
 * `tuiPanels` service, or a failed registration degrades to a log line
 * instead of failing the plugin, because the host disables a panel after
 * three consecutive crashes.
 */
import Schema from '@deepseek-ai/schemastery';
import { openInBrowser } from './gh.js';
import { createPanel } from './panel.js';
import { GhStore } from './store.js';
export const name = 'gh-panel';
/**
 * Declarative cordis inject: the fiber's intercept map is built from this
 * declaration, so `ctx.tuiPanels` is readable inside apply(), and activation
 * is deferred until the side-panel runtime has actually mounted.
 */
export const inject = ['tuiPanels'];
/** Poll cadence: 60s balances freshness against search-API rate limits. */
const MIN_INTERVAL_SEC = 15;
export const Config = Schema.object({
    intervalSec: Schema.number()
        .default(60)
        .description(`Poll cadence in seconds (floor ${MIN_INTERVAL_SEC}).`),
    pollEnabled: Schema.boolean()
        .default(true)
        .description('Periodic polling; turn off to refresh only on open / R key.'),
    repo: Schema.string()
        .default('')
        .description('Force owner/name (e.g. ccch1mneyyy/dsh-TUI) instead of auto-detecting from remote.origin.url.'),
    limit: Schema.number()
        .default(30)
        .description('Max rows per search bucket (inbox caps at 50, repo PRs at 20).'),
});
export function apply(ctx, config) {
    const logger = ctx?.logger;
    const panels = ctx?.tuiPanels;
    if (!panels || typeof panels.register !== 'function') {
        logger?.warn?.('gh-panel: ctx.tuiPanels unavailable despite inject declaration — idling.');
        return;
    }
    const store = new GhStore(config ?? {});
    const deps = {
        store,
        openUrl: (url) => openInBrowser(url),
        refresh: () => {
            void store.refresh(true);
        },
        setVisible: (v) => store.setVisible(v),
    };
    let registered = false;
    try {
        const component = createPanel(deps);
        const dispose = panels.register({
            apiVersion: 1,
            id: 'inbox',
            title: 'GitHub',
            icon: '⎇',
            component,
        });
        if (typeof dispose === 'function') {
            ctx.on('dispose', () => dispose());
        }
        registered = typeof dispose === 'function';
    }
    catch (error) {
        logger?.warn?.(`gh-panel: panel registration failed: ${error instanceof Error ? error.message : String(error)}`);
        return;
    }
    const intervalSec = Math.max(MIN_INTERVAL_SEC, Number(config?.intervalSec) || 60);
    if (config?.pollEnabled !== false) {
        // Plain global timer on purpose: cordis exposes timers through a `timer`
        // service that would need its own inject declaration. The tick consults
        // the store's visible-aware gap and backoff, so it fires but may skip.
        const timer = setInterval(() => store.maybeTick(intervalSec), intervalSec * 1000);
        if (typeof timer === 'object' && timer !== null) {
            ctx.on('dispose', () => clearInterval(timer));
        }
    }
    // Initial fetch so the first open has data — after preferences load, since
    // the picked repo feeds the repo-section resolution.
    void store.prime().then(() => store.refresh());
    logger?.info?.(`gh-panel: panel registered (dispose=${registered}), poll every ${intervalSec}s`);
}
