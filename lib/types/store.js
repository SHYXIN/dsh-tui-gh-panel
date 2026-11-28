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
import { fetchRepoList, ghAvailable, classifyError, detectRepo, fetchDiscussions, fetchInbox, fetchRepoCandidates, fetchRepoData, ghLogin, messageOfExport, } from './gh.js';
import { loadState, saveState } from './state.js';
function asNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}
function asRepo(value) {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}
const EMPTY = {
    inbox: [], discussions: [], repoList: [], login: null, repo: null, repoData: null,
    fold: { pr: false, issue: false, disc: false, repo: false, repos: false },
    lastUpdated: null, loading: false, error: null,
};
export class GhStore {
    snapshot = { ...EMPTY };
    listeners = new Set();
    inflight = false;
    stateRepo = null;
    config;
    constructor(config) {
        this.config = config ?? {};
    }
    /** Load persisted preferences before the first refresh (repo resolution). */
    async prime() {
        const state = await loadState();
        this.stateRepo = asRepo(state.repo);
        if (state.fold && typeof state.fold === 'object') {
            this.set({
                fold: {
                    pr: state.fold.pr === true,
                    issue: state.fold.issue === true,
                    disc: state.fold.disc === true,
                    repo: state.fold.repo === true,
                    repos: state.fold.repos === true,
                },
            });
        }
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
        const fold = { pr: true, issue: true, disc: true, repo: true, repos: true };
        this.set({ fold });
        void saveState({ fold });
    }
    expandAll() {
        const fold = { pr: false, issue: false, disc: false, repo: false, repos: false };
        this.set({ fold });
        void saveState({ fold });
    }
    /** Pick the repo section's target; persisted, and `repo:` config outranks it. */
    selectRepo(name) {
        this.stateRepo = name;
        void saveState({ repo: name });
        void this.refresh();
    }
    /** Picker candidates: the account's own repos, most recent push first. */
    async repoCandidates() {
        return fetchRepoCandidates(30);
    }
    /** The section target: config override, then the picked repo, then cwd. */
    resolveRepo() {
        return asRepo(this.config.repo) ?? this.stateRepo ?? detectRepo();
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
            let repoList = this.snapshot.repoList;
            const [freshRepoList, login, inboxResult] = await Promise.all([
                fetchRepoList(20).catch(() => []),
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
            let repoData = null;
            let repoError = null;
            const repo = this.resolveRepo();
            if (repo) {
                try {
                    repoData = await fetchRepoData(repo, limit);
                }
                catch (e) {
                    repoError = `当前仓库 ${repo} 拉取失败：${messageOfExport(e)}`;
                }
            }
            let error = null;
            if (repoError && discError)
                error = `${repoError}；${discError}`;
            else
                error = repoError ?? discError;
            if (rateLimited) {
                error = `${error ? `${error}；` : ''}GitHub 搜索限流：部分分组本轮缺失（按 R 重试）`;
            }
            else if (failedBuckets > 0) {
                error = `${error ? `${error}；` : ''}${failedBuckets} 个搜索分组本轮失败（按 R 重试）`;
            }
            this.set({
                inbox, login, repoList: freshRepoList, repo, repoData, discussions,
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
