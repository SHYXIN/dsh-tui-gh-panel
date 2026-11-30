/**
 * Data layer — everything arrives from the `gh` CLI so the user's existing
 * login is reused and no token ever passes through the plugin.
 *
 * Every parser is defensive: gh's JSON shapes drifted across releases
 * (`repository` may be a string or an object, `statusCheckRollup` entries mix
 * check-run and commit-status shapes), so normalization accepts both instead
 * of trusting one release's output.
 */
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
    check?: {
        check: 'passing' | 'failing' | 'pending' | null;
        checkName: string | null;
    };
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
export interface RepoListRow {
    nameWithOwner: string;
    visibility: string;
    pushedAt: string;
}
export interface Snapshot {
    inbox: InboxItem[];
    discussions: DiscussionItem[];
    repoList: RepoListRow[];
    starredList: StarredRow[];
    login: string | null;
    fold: {
        pr: boolean;
        issue: boolean;
        disc: boolean;
        repos: boolean;
    };
    lastUpdated: string | null;
    loading: boolean;
    error: string | null;
}
/** `repository` arrives as an object on some gh versions and a string on others. */
export declare function normalizeRepository(value: unknown): string;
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
export declare function fetchInbox(limit: number): Promise<InboxResult>;
export declare function repoFromUrl(url: string): string | null;
/**
 * Collapse a mixed statusCheckRollup to the worst state, keeping the name of
 * the first failing check so the panel can answer "which one is red".
 */
export declare function checkSummary(rollup: unknown): {
    check: RepoPr['check'];
    checkName: string | null;
};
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
export declare function fetchDiscussions(limit: number): Promise<DiscussionItem[]>;
/** The account's own repos, most recently pushed first (picker candidates). */
export declare function fetchRepoCandidates(limit: number): Promise<RepoCandidate[]>;
export declare function ghLogin(): Promise<string | null>;
/** One-time `gh --version` probe so a missing CLI becomes setup guidance
 * instead of a per-refresh error. */
export declare function ghAvailable(): Promise<boolean>;
export interface RepoListRow {
    nameWithOwner: string;
    visibility: string;
    pushedAt: string;
}
export interface StarredRow {
    nameWithOwner: string;
    visibility: string;
    starredAt: string;
}
export declare function fetchRepoList(limit?: number): Promise<RepoListRow[]>;
/**
 * Normalize one edge of `viewer.starredRepositories`. GraphQL ships
 * `{ starredAt, node: {…} }` edges; a bare node object is accepted too, and
 * the visibility/isPrivate drift is normalized to the RepoListRow style.
 */
export declare function normalizeStarredEdge(edge: unknown): StarredRow | null;
/**
 * Repos starred by the logged-in account, most recently starred first.
 * GraphQL (the same route as Discussions) because the REST
 * `user/starred` route answers 404 on some API deployments; `orderBy
 * STARRED_AT DESC` sorts server-side.
 */
export declare function fetchStarredList(limit?: number): Promise<StarredRow[]>;
export type ErrorKind = 'ratelimit' | 'auth' | 'network' | 'other';
/** Classify a gh failure so the panel can tell the user what to DO about it. */
export declare function classifyError(message: string): ErrorKind;
/** System browser, fire-and-forget; the panel never stalls on it. */
export declare function openInBrowser(url: string): void;
export declare function messageOfExport(error: unknown): string;
//# sourceMappingURL=gh.d.ts.map