/**
 * gh-panel — a read-only GitHub inbox side panel for dsh-TUI.
 *
 * Activation is feature-detected and fail-open: no `ctx.inject`, no
 * `tuiPanels` service, or a failed registration degrades to a log line
 * instead of failing the plugin, because the host disables a panel after
 * three consecutive crashes.
 */
import Schema from '@deepseek-ai/schemastery';
export declare const name = "gh-panel";
export declare const Config: Schema<Schemastery.ObjectS<{
    intervalSec: Schema<number, number>;
    pollEnabled: Schema<boolean, boolean>;
    repo: Schema<string, string>;
    limit: Schema<number, number>;
}>, Schemastery.ObjectT<{
    intervalSec: Schema<number, number>;
    pollEnabled: Schema<boolean, boolean>;
    repo: Schema<string, string>;
    limit: Schema<number, number>;
}>>;
export declare function apply(ctx: any, config: any): void;
//# sourceMappingURL=index.d.ts.map