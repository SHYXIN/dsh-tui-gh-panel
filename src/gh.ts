/**
 * Data layer — everything arrives from the `gh` CLI so the user's existing
 * login is reused and no token ever passes through the plugin.
 *
 * Every parser is defensive: gh's JSON shapes drifted across releases
 * (`repository` may be a string or an object, `statusCheckRollup` entries mix
 * check-run and commit-status shapes), so normalization accepts both instead
 * of trusting one release's output.
 */

import { execFile, execFileSync } from 'node:child_process';

export interface InboxItem {
  kind: 'pr' | 'issue';
  reason: 'assigned' | 'mentioned' | 'authored' | 'review-requested';
  repo: string;
  number: number;
  title: string;
  url: string;
  updatedAt: string;
  reviewDecision?: string | null;
  comments?: number;
}

export interface RepoPr {
  number: number;
  title: string;
  headRefName: string;
  url: string;
  updatedAt: string;
  check: 'passing' | 'failing' | 'pending' | null;
  checkName: string | null;
  reviewDecision: string | null;
  mergeState: string | null;
  comments: number;
}

export interface CiRun {
  workflowName: string;
  status: string;
  conclusion: string | null;
}

export interface RepoData {
  repo: string;
  defaultBranch: string | null;
  prs: RepoPr[];
  runs: CiRun[];
}

export interface RepoListRow {
  nameWithOwner: string;
  visibility: string;
  pushedAt: string;
}

export interface Snapshot {
  inbox: InboxItem[];
  discussions: DiscussionItem[];
  repoList: RepoListRow[];
  login: string | null;
  repo: string | null;
  repoData: RepoData | null;
  fold: { pr: boolean; issue: boolean; disc: boolean; repo: boolean; repos: boolean };
  lastUpdated: string | null;
  loading: boolean;
  error: string | null;
}

function run(cmd: string, args: string[], cwd?: string, timeoutMs = 20_000): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(
      cmd,
      args,
      { cwd, timeout: timeoutMs, maxBuffer: 16 * 1024 * 1024, windowsHide: true },
      (err, stdout, stderr) => {
        if (err) {
          const detail = (stderr || err.message || '').toString().trim().split('\n')[0];
          reject(new Error(`${cmd} ${args[0] ?? ''}: ${detail || 'failed'}`));
          return;
        }
        resolve(stdout.toString());
      },
    );
  });
}

async function ghJson<T>(args: string[]): Promise<T> {
  const out = await run('gh', args);
  return JSON.parse(out) as T;
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

/** `repository` arrives as an object on some gh versions and a string on others. */
export function normalizeRepository(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') return value;
  const rec = value as Record<string, unknown>;
  const name = rec.nameWithOwner ?? rec.name;
  return typeof name === 'string' ? name : '';
}

type SearchHit = {
  number?: unknown;
  title?: unknown;
  url?: unknown;
  updatedAt?: unknown;
  repository?: unknown;
  reviewDecision?: unknown;
  comments?: unknown;
};

function normalizeHit(hit: SearchHit, kind: InboxItem['kind'], reason: InboxItem['reason']): InboxItem | null {
  const url = typeof hit.url === 'string' ? hit.url : '';
  const number = typeof hit.number === 'number' ? hit.number : Number(hit.number);
  const title = typeof hit.title === 'string' ? hit.title : '';
  if (!url || !Number.isFinite(number) || !title) return null;
  const comments = Number(hit.comments);
  return {
    kind,
    reason,
    repo: normalizeRepository(hit.repository),
    number,
    title,
    url,
    updatedAt: typeof hit.updatedAt === 'string' ? hit.updatedAt : '',
    reviewDecision: typeof hit.reviewDecision === 'string' ? hit.reviewDecision : null,
    comments: Number.isFinite(comments) ? comments : 0,
  };
}

const PR_FIELDS = 'number,title,url,updatedAt,repository,author,reviewDecision,comments';
const ISSUE_FIELDS = 'number,title,url,updatedAt,repository';

/**
 * Global inbox: open PRs/issues in one of four relations to the logged-in
 * account — review-requested (someone waits on your review), assigned,
 * authored, mentioned. Six searches run through `allSettled` so an old gh
 * missing one flag still yields the other buckets; at the default 60s
 * cadence six search calls sit comfortably inside the 30/min search budget.
 */
export interface InboxResult {
  items: InboxItem[];
  /** Buckets that failed this round (tolerated — the other buckets still render). */
  failedBuckets: number;
  /** True when at least one failed bucket was a rate-limit rejection. */
  rateLimited: boolean;
}

export async function fetchInbox(limit: number): Promise<InboxResult> {
  const capped = Math.max(1, Math.min(50, Math.floor(limit) || 30));
  const searches: Array<{ kind: InboxItem['kind']; reason: InboxItem['reason']; args: string[] }> = [
    {
      kind: 'pr',
      reason: 'review-requested',
      args: ['search', 'prs', '--review-requested', '@me', '--state', 'open', '--json', PR_FIELDS, '--limit', String(capped)],
    },
    {
      kind: 'pr',
      reason: 'assigned',
      args: ['search', 'prs', '--assignee', '@me', '--state', 'open', '--json', PR_FIELDS, '--limit', String(capped)],
    },
    {
      kind: 'issue',
      reason: 'assigned',
      args: ['search', 'issues', '--assignee', '@me', '--state', 'open', '--json', ISSUE_FIELDS, '--limit', String(capped)],
    },
    {
      kind: 'pr',
      reason: 'authored',
      args: ['search', 'prs', '--author', '@me', '--state', 'open', '--json', PR_FIELDS, '--limit', String(capped)],
    },
    {
      kind: 'issue',
      reason: 'authored',
      args: ['search', 'issues', '--author', '@me', '--state', 'open', '--json', ISSUE_FIELDS, '--limit', String(capped)],
    },
    {
      kind: 'issue',
      reason: 'mentioned',
      args: ['search', 'issues', '--mentioned', '@me', '--state', 'open', '--json', ISSUE_FIELDS, '--limit', String(capped)],
    },
  ];

  // Sequential with small gaps: GitHub explicitly advises against
  // back-to-back search requests, and parallel bursts trip the secondary
  // rate limiter that returns opaque 403s.
  const results: Array<PromiseSettledResult<SearchHit[]>> = [];
  for (const s of searches) {
    try {
      results.push({ status: 'fulfilled', value: await ghJson<SearchHit[]>(s.args) });
    } catch (reason) {
      results.push({ status: 'rejected', reason });
    }
    await new Promise(resolve => setTimeout(resolve, 300));
  }
  const failures = results.filter(r => r.status === 'rejected');
  if (failures.length === searches.length) {
    const first = failures[0] as PromiseRejectedResult;
    throw new Error(`gh search failed: ${messageOf(first.reason)}`);
  }
  const rateLimited = failures.some(
    f => classifyError(messageOf((f as PromiseRejectedResult).reason)) === 'ratelimit',
  );

  const byUrl = new Map<string, InboxItem>();
  searches.forEach((s, i) => {
    const result = results[i];
    if (result.status !== 'fulfilled') return;
    for (const hit of result.value ?? []) {
      const item = normalizeHit(hit, s.kind, s.reason);
      if (!item) continue;
      const existing = byUrl.get(item.url);
      // `assigned` outranks `mentioned`, and PRs outrank issues on the same URL.
      if (!existing || rankOf(item) < rankOf(existing)) byUrl.set(item.url, item);
    }
  });

  return {
    items: [...byUrl.values()].sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1)),
    failedBuckets: failures.length,
    rateLimited,
  };
}

function rankOf(item: InboxItem): number {
  const base = item.reason === 'review-requested' ? 0
    : item.reason === 'assigned' ? 2
      : item.reason === 'authored' ? 4
        : 6;
  return base + (item.kind === 'pr' ? 0 : 1);
}

/** owner/name of the workspace the harness was started in, if it is a git checkout. */
export function detectRepo(cwd?: string): string | null {
  try {
    // sync keeps activation cheap and orderable before the first render
    const url = execFileSync('git', ['config', '--get', 'remote.origin.url'], {
      cwd: cwd ?? process.cwd(),
      timeout: 5_000,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'ignore'],
    })
      .toString()
      .trim();
    return repoFromUrl(url);
  } catch {
    return null;
  }
}

export function repoFromUrl(url: string): string | null {
  const trimmed = url.trim().replace(/\.git$/i, '');
  const https = trimmed.match(/^https?:\/\/[^/]+\/([^/]+)\/([^/?#]+)/i);
  if (https) return `${https[1]}/${https[2]}`;
  const ssh = trimmed.match(/^[^@]+@([^:/]+):([^/]+)\/([^/?#]+)/);
  if (ssh) return `${ssh[2]}/${ssh[3]}`;
  return null;
}

type RollupEntry = { state?: unknown; status?: unknown; conclusion?: unknown; name?: unknown; context?: unknown };

/**
 * Collapse a mixed statusCheckRollup to the worst state, keeping the name of
 * the first failing check so the panel can answer "which one is red".
 */
export function checkSummary(rollup: unknown): { check: RepoPr['check']; checkName: string | null } {
  if (!Array.isArray(rollup) || rollup.length === 0) return { check: null, checkName: null };
  let worst: RepoPr['check'] = 'passing';
  let pendingName: string | null = null;
  for (const entry of rollup as RollupEntry[]) {
    const s = String(entry?.conclusion ?? entry?.state ?? entry?.status ?? '').toUpperCase();
    const label = typeof entry?.name === 'string' && entry.name.trim() !== '' ? entry.name
      : typeof entry?.context === 'string' && entry.context.trim() !== '' ? entry.context
        : null;
    if (/FAIL|ERROR|CANCELLED|TIMED/.test(s)) {
      return { check: 'failing', checkName: label };
    }
    if (/PENDING|IN_PROGRESS|QUEUED|EXPECTED|STARTED|RUNNING/.test(s) && worst === 'passing') {
      worst = 'pending';
      pendingName = label;
    }
  }
  return { check: worst, checkName: worst === 'pending' ? pendingName : null };
}

/** Per-PR checks plus a default-branch workflow summary for the detected repo. */
export async function fetchRepoData(repo: string, limit: number): Promise<RepoData> {
  const capped = Math.max(1, Math.min(20, Math.floor(limit) || 15));
  const view = await ghJson<{ defaultBranchRef?: { name?: unknown } | null }>([
    'repo', 'view', repo, '--json', 'defaultBranchRef',
  ]);
  const branch = typeof view?.defaultBranchRef?.name === 'string' ? view.defaultBranchRef.name : 'main';

  const [prsResult, runsResult] = await Promise.allSettled([
    ghJson<Record<string, unknown>[]>([
      'pr', 'list', '-R', repo, '--state', 'open', '--limit', String(capped),
      '--json', 'number,title,headRefName,url,updatedAt,statusCheckRollup,reviewDecision,mergeStateStatus,comments',
    ]),
    ghJson<Record<string, unknown>[]>([
      'run', 'list', '-R', repo, '--branch', branch, '--limit', '3',
      '--json', 'workflowName,status,conclusion',
    ]),
  ]);

  const prs: RepoPr[] = prsResult.status === 'fulfilled'
    ? (prsResult.value ?? []).map(p => {
        const summary = checkSummary(p.statusCheckRollup);
        const comments = Number(p.comments);
        return {
          number: Number(p.number),
          title: String(p.title ?? ''),
          headRefName: String(p.headRefName ?? ''),
          url: String(p.url ?? ''),
          updatedAt: String(p.updatedAt ?? ''),
          check: summary.check,
          checkName: summary.checkName,
          reviewDecision: typeof p.reviewDecision === 'string' ? p.reviewDecision : null,
          mergeState: typeof p.mergeStateStatus === 'string' ? p.mergeStateStatus : null,
          comments: Number.isFinite(comments) ? comments : 0,
        };
      }).filter(p => Number.isFinite(p.number) && p.title)
      .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
    : [];

  const runs: CiRun[] = runsResult.status === 'fulfilled'
    ? (runsResult.value ?? []).map(r => ({
        workflowName: String(r.workflowName ?? ''),
        status: String(r.status ?? ''),
        conclusion: r.conclusion == null ? null : String(r.conclusion),
      })).filter(r => r.workflowName)
    : [];

  return { repo, defaultBranch: branch, prs, runs };
}

export interface DiscussionItem {
  number: number;
  title: string;
  url: string;
  updatedAt: string;
  repo: string;
}

export interface RepoCandidate {
  name: string;
  pushedAt: string;
}

/**
 * Discussions involving the logged-in account. `involves:@me` is the only
 * qualifier verified against the live GraphQL API — `mentions:@me` is
 * silently ignored by the discussion search index (it matches everything),
 * so it must never be sent.
 */
export async function fetchDiscussions(limit: number): Promise<DiscussionItem[]> {
  const capped = Math.max(1, Math.min(20, Math.floor(limit) || 10));
  const query = 'query($first: Int!) { search(type: DISCUSSION, query: "involves:@me", first: $first) { nodes { ... on Discussion { number title url updatedAt repository { nameWithOwner } } } } }';
  const res = await ghJson<{
    data?: {
      search?: {
        nodes?: Array<{
          number?: unknown;
          title?: unknown;
          url?: unknown;
          updatedAt?: unknown;
          repository?: { nameWithOwner?: unknown } | null;
        }>;
      };
    };
    errors?: Array<{ message?: unknown }>;
  }>(['api', 'graphql', '-f', `query=${query}`, '-F', `first=${capped}`]);
  if (res.errors?.length) {
    const first = res.errors[0];
    throw new Error(typeof first?.message === 'string' ? first.message : 'GraphQL search failed');
  }
  const nodes = res.data?.search?.nodes ?? [];
  return nodes
    .map(n => ({
      number: Number(n.number),
      title: String(n.title ?? ''),
      url: String(n.url ?? ''),
      updatedAt: String(n.updatedAt ?? ''),
      repo: typeof n.repository?.nameWithOwner === 'string'
        ? n.repository.nameWithOwner
        : normalizeRepository(n.repository),
    }))
    .filter(d => d.title !== '' && d.url !== '' && Number.isFinite(d.number));
}

/** The account's own repos, most recently pushed first (picker candidates). */
export async function fetchRepoCandidates(limit: number): Promise<RepoCandidate[]> {
  const capped = Math.max(1, Math.min(50, Math.floor(limit) || 10));
  const list = await ghJson<Array<{ nameWithOwner?: unknown; pushedAt?: unknown }>>([
    'repo', 'list', '--limit', String(capped * 2), '--json', 'nameWithOwner,pushedAt',
  ]);
  return (list ?? [])
    .map(r => ({
      name: typeof r.nameWithOwner === 'string' ? r.nameWithOwner : '',
      pushedAt: typeof r.pushedAt === 'string' ? r.pushedAt : '',
    }))
    .filter(r => r.name !== '')
    .sort((a, b) => (a.pushedAt < b.pushedAt ? 1 : -1))
    .slice(0, capped);
}

let loginCache: { value: string | null; at: number } | null = null;

export async function ghLogin(): Promise<string | null> {
  if (loginCache && Date.now() - loginCache.at < 600_000) return loginCache.value;
  try {
    const user = await ghJson<{ login?: unknown }>(['api', 'user']);
    loginCache = { value: typeof user?.login === 'string' ? user.login : null, at: Date.now() };
  } catch {
    loginCache = { value: null, at: Date.now() };
  }
  return loginCache.value;
}

let ghProbe: boolean | null = null;

/** One-time `gh --version` probe so a missing CLI becomes setup guidance
 * instead of a per-refresh error. */
export async function ghAvailable(): Promise<boolean> {
  if (ghProbe !== null) return ghProbe;
  try {
    await run('gh', ['--version'], undefined, 10_000);
    ghProbe = true;
  } catch {
    ghProbe = false;
  }
  return ghProbe;
}

export interface RepoListRow {
  nameWithOwner: string;
  visibility: string;
  pushedAt: string;
}

export async function fetchRepoList(limit = 500): Promise<RepoListRow[]> {
  const capped = Math.max(1, Math.min(500, limit));
  const j = await ghJson<Array<Record<string, unknown>>>([
    'repo', 'list', '--paginate', '--limit', String(capped), '--json', 'nameWithOwner,visibility,isPrivate,pushedAt',
  ]);
  return (j ?? [])
    .map(r => ({
      nameWithOwner: String(r.nameWithOwner ?? ''),
      visibility: String(r.visibility ?? (r.isPrivate ? 'Private' : 'Public')),
      pushedAt: String(r.pushedAt ?? ''),
    }))
    .filter(r => r.nameWithOwner !== '')
    .sort((a, b) => (a.pushedAt < b.pushedAt ? 1 : -1));
}

export type ErrorKind = 'ratelimit' | 'auth' | 'network' | 'other';

/** Classify a gh failure so the panel can tell the user what to DO about it. */
export function classifyError(message: string): ErrorKind {
  const m = message.toLowerCase();
  if (/secondary rate|rate limit|abuse detection|http 403/.test(m)) return 'ratelimit';
  if (/http 401|bad credentials|authentication|unauthorized|gh auth/.test(m)) return 'auth';
  if (/enotfound|econn|etimedout|timeout|socket hang up|network/.test(m)) return 'network';
  return 'other';
}

/** System browser, fire-and-forget; the panel never stalls on it. */
export function openInBrowser(url: string): void {
  const command = process.platform === 'win32' ? 'cmd' : process.platform === 'darwin' ? 'open' : 'xdg-open';
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url];
  execFile(command, args, { windowsHide: true, timeout: 10_000 }, () => undefined);
}

export function messageOfExport(error: unknown): string {
  return messageOf(error);
}
