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
    if (typeof ctx?.inject !== 'function') {
        logger?.warn?.('gh-panel: ctx.inject unavailable — host without service injection; idling.');
        return;
    }
    // cordis access control: reading ctx.tuiPanels directly throws
    // "cannot get property without inject". The injected callback both grants
    // access and defers activation until the side-panel runtime has mounted.
    ctx.inject(['tuiPanels'], (host) => {
        const panels = host?.tuiPanels;
        if (!panels || typeof panels.register !== 'function') {
            logger?.warn?.('gh-panel: tuiPanels unavailable after inject — idling.');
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
                host.on('dispose', () => dispose());
            }
        }
        catch (error) {
            logger?.warn?.(`gh-panel: panel registration failed: ${error instanceof Error ? error.message : String(error)}`);
            return;
        }
        const intervalSec = Math.max(MIN_INTERVAL_SEC, Number(config?.intervalSec) || 60);
        if (config?.pollEnabled !== false) {
            const timer = typeof host.setInterval === 'function'
                ? host.setInterval(() => void store.refresh(), intervalSec * 1000)
                : setInterval(() => void store.refresh(), intervalSec * 1000);
            if (typeof host.setInterval !== 'function' && typeof timer === 'object' && timer !== null) {
                host.on('dispose', () => clearInterval(timer));
            }
        }
        // Initial fetch so the first open has data.
        void store.refresh();
    });
}
