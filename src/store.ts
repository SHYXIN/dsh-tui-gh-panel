/**
 * External store for the panel. Lives outside React so polling continues
 * while another panel tab is on screen, and `useSyncExternalStore` picks the
 * latest snapshot up the moment this panel mounts again.
 */

import {
  detectRepo, fetchInbox, fetchRepoData, ghLogin, messageOfExport,
  type RepoData, type Snapshot,
} from './gh.js';

export interface StoreConfig {
  intervalSec?: unknown;
  pollEnabled?: unknown;
  repo?: unknown;
  limit?: unknown;
}

function asNumber(value: unknown, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function asRepo(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

const EMPTY: Snapshot = {
  inbox: [], login: null, repo: null, repoData: null,
  lastUpdated: null, loading: false, error: null,
};

export class GhStore {
  snapshot: Snapshot = { ...EMPTY };

  private listeners = new Set<() => void>();
  private inflight = false;
  private config: StoreConfig;

  constructor(config: StoreConfig) {
    this.config = config ?? {};
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = (): Snapshot => this.snapshot;

  private set(partial: Partial<Snapshot>): void {
    this.snapshot = { ...this.snapshot, ...partial };
    this.listeners.forEach(l => l());
  }

  async refresh(): Promise<void> {
    if (this.inflight) return;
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

      let repoData: RepoData | null = null;
      let repoError: string | null = null;
      const repo = asRepo(this.config.repo) ?? detectRepo();
      if (repo) {
        try {
          repoData = await fetchRepoData(repo, limit);
        } catch (e) {
          repoError = `当前仓库 ${repo} 拉取失败：${messageOfExport(e)}`;
        }
      }

      this.set({
        inbox, login, repo, repoData,
        error: repoError,
        lastUpdated: new Date().toISOString(),
        loading: false,
      });
    } catch (e) {
      this.set({ loading: false, error: messageOfExport(e), lastUpdated: new Date().toISOString() });
    } finally {
      this.inflight = false;
    }
  }
}
