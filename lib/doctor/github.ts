import { diagnose, type RepoMeta, type RepoReport, type Run, type TreeEntry } from './health.ts';

export interface Snapshot {
  owner: string;
  generatedAt: string;
  repos: RepoReport[];
}

export class GitHubError extends Error {
  status: number;
  rateLimited: boolean;
  constructor(status: number, message: string, rateLimited = false) {
    super(message);
    this.status = status;
    this.rateLimited = rateLimited;
  }
}

type Fetch = typeof fetch;

export function createClient(token?: string, fetcher: Fetch = (...a) => fetch(...a)) {
  return async function get<T>(path: string): Promise<T> {
    const headers: Record<string, string> = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetcher(`https://api.github.com${path}`, { headers });
    if (res.ok) return (await res.json()) as T;
    const limited = res.status === 429 || (res.status === 403 && res.headers.get('x-ratelimit-remaining') === '0');
    const message = limited
      ? 'GitHub rate limit reached. Add a token or try again later.'
      : res.status === 401
        ? 'GitHub rejected the token.'
        : `GitHub answered ${res.status} for ${path}`;
    throw new GitHubError(res.status, message, limited);
  };
}

type Client = ReturnType<typeof createClient>;

/* eslint-disable @typescript-eslint/no-explicit-any */
const toMeta = (r: any): RepoMeta => ({
  name: r.name,
  fullName: r.full_name,
  url: r.html_url,
  description: r.description,
  language: r.language,
  defaultBranch: r.default_branch,
  private: r.private,
  fork: r.fork,
  archived: r.archived,
  stars: r.stargazers_count,
  openIssues: r.open_issues_count,
  pushedAt: r.pushed_at,
});

async function listRepos(get: Client, owner: string, authenticated: boolean): Promise<RepoMeta[]> {
  let base = `/users/${encodeURIComponent(owner)}/repos?type=owner`;
  if (authenticated) {
    // App tokens, such as the one GitHub Actions provides, have no user and get 403 here.
    const me = await get<{ login: string }>('/user').catch((error) => {
      if (error instanceof GitHubError && error.status === 403 && !error.rateLimited) return null;
      throw error;
    });
    // Only the token owner's own listing includes private repositories.
    if (me?.login.toLowerCase() === owner.toLowerCase()) base = '/user/repos?affiliation=owner';
  }
  const all: RepoMeta[] = [];
  for (let page = 1; ; page++) {
    const batch = await get<any[]>(`${base}&per_page=100&page=${page}`);
    all.push(...batch.map(toMeta));
    if (batch.length < 100) return all;
  }
}

async function inspect(get: Client, repo: RepoMeta): Promise<RepoReport> {
  const warnings: string[] = [];
  const branch = encodeURIComponent(repo.defaultBranch);

  const soft = async <T>(label: string, empty: T, load: () => Promise<T>): Promise<T | null> => {
    try {
      return await load();
    } catch (error) {
      if (!(error instanceof GitHubError) || error.rateLimited || error.status === 401) throw error;
      if (error.status === 409) return empty; // repository with no commits
      warnings.push(`Could not read ${label} (HTTP ${error.status}).`);
      return null;
    }
  };

  const [tree, runs] = await Promise.all([
    soft<TreeEntry[]>('files', [], async () => {
      const data = await get<{ tree: TreeEntry[]; truncated: boolean }>(`/repos/${repo.fullName}/git/trees/${branch}?recursive=1`);
      if (data.truncated) warnings.push('File list was truncated by GitHub.');
      return data.tree;
    }),
    soft<Run[]>('workflow runs', [], async () => {
      const data = await get<{ workflow_runs: any[] }>(`/repos/${repo.fullName}/actions/runs?branch=${branch}&per_page=30`);
      // Dependabot's own update jobs are not the project's CI.
      const own = data.workflow_runs.filter((r) => !r.path?.startsWith('dynamic/dependabot/'));
      return own.map((r) => ({
        workflowId: r.workflow_id,
        name: r.name,
        status: r.status,
        conclusion: r.conclusion,
        url: r.html_url,
        createdAt: r.created_at,
      }));
    }),
  ]);

  return diagnose(repo, tree, runs, new Date(), warnings);
}

export interface ScanOptions {
  token?: string;
  fetcher?: Fetch;
  concurrency?: number;
  onProgress?: (done: number, total: number) => void;
}

export async function scan(owner: string, options: ScanOptions = {}): Promise<Snapshot> {
  const get = createClient(options.token, options.fetcher);
  const repos = await listRepos(get, owner, !!options.token);
  const reports: RepoReport[] = new Array(repos.length);
  let next = 0;
  let done = 0;
  let failed = false;

  const worker = async () => {
    while (!failed && next < repos.length) {
      const i = next++;
      try {
        reports[i] = await inspect(get, repos[i]);
      } catch (error) {
        failed = true;
        throw error;
      }
      options.onProgress?.(++done, repos.length);
    }
  };
  await Promise.all(Array.from({ length: options.concurrency ?? 6 }, worker));

  return { owner, generatedAt: new Date().toISOString(), repos: reports };
}
