import { describe, expect, it } from 'vitest';
import { scan } from '../lib/doctor/github.ts';
import { ciState, diagnose, latestPerWorkflow, summarize, type RepoMeta, type Run } from '../lib/doctor/health.ts';

const meta = (over: Partial<RepoMeta> = {}): RepoMeta => ({
  name: 'demo', fullName: 'me/demo', url: 'https://github.com/me/demo', description: 'A demo', language: 'TypeScript',
  defaultBranch: 'main', private: false, fork: false, archived: false, stars: 0, openIssues: 0,
  pushedAt: '2026-12-01T00:00:00Z', ...over,
});
const run = (workflowId: number, conclusion: string | null, day: number): Run => ({
  workflowId, name: `w${workflowId}`, conclusion, status: conclusion ? 'completed' : 'in_progress',
  url: '', createdAt: `2026-12-${String(day).padStart(2, '0')}T00:00:00Z`,
});
const files = (...paths: string[]) => paths.map((path) => ({ path, type: 'blob', size: 1000 }));
const now = new Date('2026-12-24T00:00:00Z');
const failed = (r: ReturnType<typeof diagnose>) => r.findings.filter((f) => !f.ok).map((f) => f.id).sort();

describe('diagnose', () => {
  it('gives a tidy repository full marks', () => {
    const tree = files('README.md', 'LICENSE', '.gitignore', 'src/a.ts', 'test/a.test.ts', '.github/workflows/ci.yml', '.env.example');
    expect(diagnose(meta(), tree, [run(1, 'success', 2)], now).score).toBe(100);
  });

  it('finds committed build output and env files', () => {
    const report = diagnose(meta(), files('src/a.rs', 'src-tauri/plugin/target/debug/x', '.env'), [], now);
    expect(failed(report)).toEqual(expect.arrayContaining(['junk', 'env', 'tests', 'readme', 'license']));
  });

  it('skips checks whose data could not be read', () => {
    const report = diagnose(meta(), null, null, now);
    expect(report.findings.map((f) => f.id).sort()).toEqual(['active', 'description']);
  });

  it('judges each workflow by its latest meaningful run', () => {
    const latest = latestPerWorkflow([run(1, 'failure', 1), run(1, 'success', 3), run(2, 'failure', 2), run(2, 'skipped', 5)]);
    expect(latest.map((w) => w.conclusion)).toEqual(['success', 'failure']);
    expect(ciState(latest)).toBe('failing');
  });

  it('leaves forks out of the average', () => {
    const good = diagnose(meta(), null, null, now);
    const fork = diagnose(meta({ fork: true, description: null }), null, null, now);
    expect(summarize([good, fork])).toMatchObject({ total: 2, own: 1, average: 100 });
  });
});

describe('scan', () => {
  const api = (routes: Record<string, [number, unknown]>) =>
    (async (url: string | URL | Request) => {
      const key = Object.keys(routes).find((k) => String(url).includes(k))!;
      const [status, body] = routes[key];
      return new Response(JSON.stringify(body), { status, headers: status === 403 ? { 'x-ratelimit-remaining': '0' } : {} });
    }) as typeof fetch;

  const listing: [number, unknown] = [200, [{ name: 'demo', full_name: 'me/demo', default_branch: 'main', pushed_at: '2026-12-01T00:00:00Z', private: false, fork: false }]];

  it('treats an empty repository as having no files', async () => {
    const result = await scan('me', { fetcher: api({ '/users/me/repos': listing, '/git/trees/': [409, {}], '/actions/runs': [200, { workflow_runs: [] }] }) });
    expect(result.repos[0].findings.find((f) => f.id === 'readme')?.ok).toBe(false);
  });

  it('works with an Actions token, which cannot read /user', async () => {
    const fetcher = (async (url: string | URL | Request) => {
      const path = String(url);
      if (path.endsWith('/user')) return new Response('{}', { status: 403 });
      if (path.includes('/users/me/repos')) return Response.json(listing[1]);
      return Response.json(path.includes('/git/trees/') ? { tree: [] } : { workflow_runs: [] });
    }) as typeof fetch;
    const result = await scan('me', { token: 'ghs_x', fetcher });
    expect(result.repos.map((r) => r.name)).toEqual(['demo']);
  });

  it('ignores Dependabot update jobs', async () => {
    const workflow_runs = [{ workflow_id: 1, path: 'dynamic/dependabot/dependabot-updates', status: 'completed', conclusion: 'failure', created_at: '2026-12-01T00:00:00Z' }];
    const result = await scan('me', { fetcher: api({ '/users/me/repos': listing, '/git/trees/': [200, { tree: [] }], '/actions/runs': [200, { workflow_runs }] }) });
    expect(result.repos[0].ci).toBe('none');
  });

  it('stops with a clear message at the rate limit', async () => {
    await expect(scan('me', { fetcher: api({ '/users/me/repos': listing, '/git/trees/': [403, {}], '/actions/runs': [403, {}] }) })).rejects.toThrow('rate limit');
  });
});
