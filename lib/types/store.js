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
import { fetchRepoList, fetchStarredList, ghAvailable, classifyError, fetchDiscussions, fetchInbox, ghLogin, messageOfExport, } from './gh.js';
import { saveState } from './state.js';
function asNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}
function asRepo(value) {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}
const EMPTY = {
    inbox: [], discussions: [], repoList: [], starredList: [], login: null,
    fold: { pr: false, issue: false, disc: false, repos: false },
    lastUpdated: null, loading: false, error: null,
};
export class GhStore {
    snapshot = { ...EMPTY };
    listeners = new Set();
    inflight = false;
    config;
    constructor(config) {
        this.config = config ?? {};
    }
    setVisible(v) {
        // kept as a no-op for panel-deps compatibility; there is no polling to
        // slow down anymore — refresh happens on activation and on `R`.
    }
    subscribe = (listener) => {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    };
    getSnapshot = () => this.snapshot;
    set(partial) {
        this.snapshot = { ...this.snapshot, ...partial };
        this.listeners.forEach(l => l());
    }
    /** Fold toggle; persisted so the layout survives restarts. Number-key
     * addressing (1-4) keeps folded sections reachable from the keyboard. */
    toggleFold(key) {
        const fold = { ...this.snapshot.fold, [key]: !this.snapshot.fold[key] };
        this.set({ fold });
        void saveState({ fold });
    }
    collapseAll() {
        const fold = { pr: true, issue: true, disc: true, repos: true };
        this.set({ fold });
        void saveState({ fold });
    }
    expandAll() {
        const fold = { pr: false, issue: false, disc: false, repos: false };
        this.set({ fold });
        void saveState({ fold });
    }
    async refresh() {
        if (this.inflight)
            return;
        this.inflight = true;
        this.set({ loading: true, error: null });
        try {
            if (!(await ghAvailable())) {
                this.set({
                    loading: false,
                    error: 'gh CLI 不可用 — 安装：winget install GitHub.cli，然后 gh auth login',
                    lastUpdated: new Date().toISOString(),
                });
                return;
            }
            const limit = asNumber(this.config.limit, 30);
            const [freshRepoList, freshStarred, login, inboxResult] = await Promise.all([
                fetchRepoList().catch(() => []),
                fetchStarredList().catch(() => []),
                ghLogin(),
                fetchInbox(limit).catch(e => {
                    throw new Error(`${messageOfExport(e)}（gh 需已安装并登录：gh auth status）`);
                }),
            ]);
            const { items: inbox, failedBuckets, rateLimited } = inboxResult;
            // Discussions come after the searches (one GraphQL call, tolerated to
            // fail without touching the inbox data).
            let discussions = this.snapshot.discussions;
            let discError = null;
            try {
                discussions = await fetchDiscussions(Math.max(3, Math.min(10, Math.ceil(limit / 3))));
            }
            catch (e) {
                discError = `Discussions 拉取失败：${messageOfExport(e)}`;
            }
            let error = null;
            if (discError)
                error = discError;
            if (rateLimited) {
                error = `${error ? `${error}；` : ''}GitHub 搜索限流：部分分组本轮缺失（按 R 重试）`;
            }
            else if (failedBuckets > 0) {
                error = `${error ? `${error}；` : ''}${failedBuckets} 个搜索分组本轮失败（按 R 重试）`;
            }
            this.set({
                inbox, login, repoList: freshRepoList, starredList: freshStarred, discussions,
                error,
                lastUpdated: new Date().toISOString(),
                loading: false,
            });
        }
        catch (e) {
            const msg = messageOfExport(e);
            const kind = classifyError(msg);
            if (kind === 'ratelimit') {
                this.set({
                    loading: false,
                    error: `GitHub 限流：等几分钟再按 R 重试（${msg}）`,
                    lastUpdated: new Date().toISOString(),
                });
            }
            else if (kind === 'auth') {
                this.set({
                    loading: false,
                    error: `gh 认证失败：运行 gh auth login（${msg}）`,
                    lastUpdated: new Date().toISOString(),
                });
            }
            else {
                this.set({ loading: false, error: msg, lastUpdated: new Date().toISOString() });
            }
        }
        finally {
            this.inflight = false;
        }
    }
}
