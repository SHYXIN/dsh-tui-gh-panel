/**
 * External store for the panel. Lives outside React so polling continues
 * while another panel tab is on screen, and `useSyncExternalStore` picks the
 * latest snapshot up the moment this panel mounts again.
 */
import { detectRepo, fetchInbox, fetchRepoData, ghLogin, messageOfExport, } from './gh.js';
function asNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) && n > 0 ? n : fallback;
}
function asRepo(value) {
    return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}
const EMPTY = {
    inbox: [], login: null, repo: null, repoData: null,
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
    async refresh() {
        if (this.inflight)
            return;
        this.inflight = true;
        this.set({ loading: true, error: null });
        try {
            const limit = asNumber(this.config.limit, 30);
            const [login, inbox] = await Promise.all([
                ghLogin(),
                fetchInbox(limit).catch(e => {
                    throw new Error(`${messageOfExport(e)}（gh CLI 需已安装并登录：gh auth status）`);
                }),
            ]);
            let repoData = null;
            let repoError = null;
            const repo = asRepo(this.config.repo) ?? detectRepo();
            if (repo) {
                try {
                    repoData = await fetchRepoData(repo, limit);
                }
                catch (e) {
                    repoError = `当前仓库 ${repo} 拉取失败：${messageOfExport(e)}`;
                }
            }
            this.set({
                inbox, login, repo, repoData,
                error: repoError,
                lastUpdated: new Date().toISOString(),
                loading: false,
            });
        }
        catch (e) {
            this.set({ loading: false, error: messageOfExport(e), lastUpdated: new Date().toISOString() });
        }
        finally {
            this.inflight = false;
        }
    }
}
