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
export const Config = Schema.object({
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
            void store.refresh();
        },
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
    // No polling by design: refresh happens at activation and on `R`. The
    // panel stays a quiet mirror the user drives, per product decision.
    void store.prime().then(() => store.refresh());
    logger?.info?.('gh-panel: panel registered (manual refresh mode)');
}
