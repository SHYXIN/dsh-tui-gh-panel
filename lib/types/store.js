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
import { ghAvailable, classifyError, detectRepo, fetchDiscussions, fetchInbox, fetchRepoCandidates, fetchRepoData, ghLogin, messageOfExport, } from './gh.js';
import { loadState, saveState } from './state.js';
function asNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}
function asRepo(value) {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}
const EMPTY = {
    inbox: [], discussions: [], login: null, repo: null, repoData: null,
    fold: { pr: false, issue: false, disc: false, repo: false },
    lastUpdated: null, loading: false, error: null,
};
const RATE_LIMIT_BACKOFF_MS = 180_000;
const HARD_RATE_LIMIT_BACKOFF_MS = 300_000;
export class GhStore {
    snapshot = { ...EMPTY };
    /** Whether the panel column currently shows this panel (drives tick gap). */
    visible = true;
    listeners = new Set();
    inflight = false;
    backoffUntil = 0;
    lastRefreshAt = 0;
    stateRepo = null;
    config;
    constructor(config) {
        this.config = config ?? {};
    }
    /** Load persisted preferences before the first refresh (repo resolution). */
    async prime() {
        const state = await loadState();
        this.stateRepo = asRepo(state.repo);
        const fold = this.snapshot.fold;
        if (state.fold && typeof state.fold === 'object') {
            fold.pr = state.fold.pr === true;
            fold.issue = state.fold.issue === true;
            fold.disc = state.fold.disc === true;
            fold.repo = state.fold.repo === true;
        }
        this.set({ fold: { ...fold } });
    }
    setVisible(v) {
        this.visible = v;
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
    /** Fold toggle from the panel; persisted so the layout survives restarts. */
    toggleFold(key) {
        const fold = { ...this.snapshot.fold, [key]: !this.snapshot.fold[key] };
        this.set({ fold });
        void saveState({ fold });
    }
    /** Pick the repo section's target; persisted, and `repo:` config outranks it. */
    selectRepo(name) {
        this.stateRepo = name;
        void saveState({ repo: name });
        void this.refresh(true);
    }
    /** Picker candidates: the account's own repos, most recent push first. */
    async repoCandidates() {
        return fetchRepoCandidates(10);
    }
    /** The section target: config override, then the picked repo, then cwd. */
    resolveRepo() {
        return asRepo(this.config.repo) ?? this.stateRepo ?? detectRepo();
    }
    /** Called by the activation timer; gaps stretch 3× while the panel is hidden. */
    maybeTick(intervalSec) {
        const base = Math.max(1, intervalSec) * 1000;
        const gap = this.visible ? base : base * 3;
        if (Date.now() - this.lastRefreshAt < gap)
            return;
        void this.refresh();
    }
    async refresh(force = false) {
        if (this.inflight)
            return;
        if (!force && Date.now() < this.backoffUntil)
            return;
        this.inflight = true;
        this.lastRefreshAt = Date.now();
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
            const [login, inboxResult] = await Promise.all([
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
                this.backoffUntil = Date.now() + RATE_LIMIT_BACKOFF_MS;
                error = `${error ? `${error}；` : ''}GitHub 搜索限流：暂停轮询 3 分钟，缺失的分组下轮自动补齐`;
            }
            else if (failedBuckets > 0) {
                error = `${error ? `${error}；` : ''}${failedBuckets} 个搜索分组本轮失败，下轮自动重试`;
            }
            this.set({
                inbox, login, repo, repoData, discussions,
                error,
                lastUpdated: new Date().toISOString(),
                loading: false,
            });
        }
        catch (e) {
            const msg = messageOfExport(e);
            const kind = classifyError(msg);
            if (kind === 'ratelimit') {
                this.backoffUntil = Date.now() + HARD_RATE_LIMIT_BACKOFF_MS;
                this.set({
                    loading: false,
                    error: `GitHub 限流：暂停轮询 5 分钟后自动恢复（${msg}）`,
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
