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
    reason: 'assigned' | 'mentioned' | 'authored';
    repo: string;
    number: number;
    title: string;
    url: string;
    updatedAt: string;
}
export interface RepoPr {
    number: number;
    title: string;
    headRefName: string;
    url: string;
    updatedAt: string;
    check: 'passing' | 'failing' | 'pending' | null;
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
export interface Snapshot {
    inbox: InboxItem[];
    login: string | null;
    repo: string | null;
    repoData: RepoData | null;
    lastUpdated: string | null;
    loading: boolean;
    error: string | null;
}
/** `repository` arrives as an object on some gh versions and a string on others. */
export declare function normalizeRepository(value: unknown): string;
/**
 * Global inbox: open PRs/issues assigned to the logged-in account, open items
 * it authored (most repos never auto-assign the author, but authored work is
 * exactly what the inbox is for), and open issues mentioning it. The five
 * searches run through `allSettled` so an old gh without one flag still
 * yields the other buckets.
 */
export declare function fetchInbox(limit: number): Promise<InboxItem[]>;
/** owner/name of the workspace the harness was started in, if it is a git checkout. */
export declare function detectRepo(cwd?: string): string | null;
export declare function repoFromUrl(url: string): string | null;
export declare function checkOf(rollup: unknown): RepoPr['check'];
/** Per-PR checks plus a default-branch workflow summary for the detected repo. */
export declare function fetchRepoData(repo: string, limit: number): Promise<RepoData>;
export declare function ghLogin(): Promise<string | null>;
/** System browser, fire-and-forget; the panel never stalls on it. */
export declare function openInBrowser(url: string): void;
export declare function messageOfExport(error: unknown): string;
//# sourceMappingURL=gh.d.ts.map