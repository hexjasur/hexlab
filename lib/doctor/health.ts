export type Severity = 'high' | 'medium' | 'low';

export interface RepoMeta {
  name: string;
  fullName: string;
  url: string;
  description: string | null;
  language: string | null;
  defaultBranch: string;
  private: boolean;
  fork: boolean;
  archived: boolean;
  stars: number;
  openIssues: number;
  pushedAt: string;
}

export interface TreeEntry {
  path: string;
  size?: number;
  type: string;
}

export interface Run {
  workflowId: number;
  name: string;
  status: string;
  conclusion: string | null;
  url: string;
  createdAt: string;
}

export interface Finding {
  id: string;
  title: string;
  ok: boolean;
  severity: Severity;
  detail: string;
}

export interface RepoReport extends RepoMeta {
  score: number;
  ci: 'passing' | 'failing' | 'running' | 'none';
  workflows: Run[];
  findings: Finding[];
  /** Set when part of the data could not be read; affected checks are omitted. */
  warnings: string[];
}

const WEIGHT: Record<string, number> = {
  'ci-green': 20,
  readme: 15,
  tests: 15,
  junk: 15,
  env: 15,
  license: 10,
  ci: 10,
  description: 5,
  gitignore: 5,
  active: 5,
};

const JUNK = /(^|\/)(node_modules|target|\.next|__pycache__)\//;
const ENV = /(^|\/)\.env(\.(local|production|development))?$/;
const TEST = /(^|\/)(tests?|__tests__)\/|[._](test|spec)\.[cm]?[jt]sx?$|(^|\/)test_[^/]+\.py$|_test\.(go|py|rs)$/;
const CODE = /\.([cm]?[jt]sx?|py|rs|go|java|kt|cs|cpp|c|swift|dart|lua)$/;
const FAILED = new Set(['failure', 'timed_out', 'startup_failure']);
const DAY = 86_400_000;

const mb = (bytes: number) => `${(bytes / 1_000_000).toFixed(1)} MB`;

/** Latest run of each workflow; runs may arrive in any order. */
export function latestPerWorkflow(runs: Run[]): Run[] {
  const latest = new Map<number, Run>();
  for (const run of [...runs].sort((a, b) => b.createdAt.localeCompare(a.createdAt))) {
    if (run.conclusion === 'skipped' || run.conclusion === 'cancelled') continue;
    if (!latest.has(run.workflowId)) latest.set(run.workflowId, run);
  }
  return [...latest.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function ciState(workflows: Run[]): RepoReport['ci'] {
  if (workflows.length === 0) return 'none';
  if (workflows.some((w) => FAILED.has(w.conclusion ?? ''))) return 'failing';
  if (workflows.some((w) => w.status !== 'completed')) return 'running';
  return 'passing';
}

/** `tree` or `runs` is null when it could not be read: the checks that need it are skipped. */
export function diagnose(
  repo: RepoMeta,
  tree: TreeEntry[] | null,
  runs: Run[] | null,
  now: Date = new Date(),
  warnings: string[] = [],
): RepoReport {
  const findings: Finding[] = [];
  const check = (id: string, severity: Severity, ok: boolean, title: string, detail: string) =>
    findings.push({ id, severity, ok, title, detail });

  check('description', 'low', !!repo.description?.trim(), 'Description', 'Add a one-line description on the repository page.');

  const idle = Math.floor((now.getTime() - Date.parse(repo.pushedAt)) / DAY);
  check('active', 'low', repo.archived || idle <= 365, 'Recently active', `No pushes for ${idle} days. Archive it if it is finished.`);

  const workflows = latestPerWorkflow(runs ?? []);
  const ci = ciState(workflows);

  if (tree) {
    const files = tree.filter((e) => e.type === 'blob');
    const paths = files.map((f) => f.path);
    const hasCode = paths.some((p) => CODE.test(p));

    check('readme', 'high', paths.some((p) => /^readme(\.|$)/i.test(p)), 'README', 'Say what the project does and how to run it.');
    if (!repo.private) {
      check('license', 'medium', paths.some((p) => /^(licen[cs]e|copying)/i.test(p)), 'License', 'Without a license nobody may legally reuse this code.');
    }

    const junk = files.filter((f) => JUNK.test(f.path));
    const junkSize = junk.reduce((sum, f) => sum + (f.size ?? 0), 0);
    check('junk', 'high', junk.length === 0, 'No build output in git', `${junk.length} generated files (${mb(junkSize)}) are committed, e.g. ${junk[0]?.path}.`);

    const env = paths.filter((p) => ENV.test(p));
    check('env', 'medium', env.length === 0, 'No env files in git', `${env.join(', ')} is committed. Make sure it holds no secrets.`);

    if (hasCode) {
      check('tests', 'medium', paths.some((p) => TEST.test(p)), 'Tests', 'No test files found by name.');
      check('gitignore', 'low', paths.includes('.gitignore'), '.gitignore', 'Add one so build output stays out of git.');
      check('ci', 'medium', paths.some((p) => /^\.github\/workflows\/.+\.ya?ml$/.test(p)), 'CI workflow', 'Add a GitHub Actions workflow that builds and tests.');
    }
  }

  if (ci !== 'none') {
    const broken = workflows.filter((w) => FAILED.has(w.conclusion ?? '')).map((w) => w.name);
    check('ci-green', 'high', ci !== 'failing', 'Workflows passing', `Failing: ${broken.join(', ')}.`);
  }

  const total = findings.reduce((sum, f) => sum + WEIGHT[f.id], 0);
  const passed = findings.reduce((sum, f) => sum + (f.ok ? WEIGHT[f.id] : 0), 0);

  return { ...repo, score: Math.round((passed / total) * 100), ci, workflows, findings, warnings };
}

export interface Summary {
  total: number;
  own: number;
  average: number;
  healthy: number;
  failing: number;
}

export const isOwnActive = (r: RepoReport) => !r.fork && !r.archived;

/** Forks and archived repositories are listed but do not count towards the score. */
export function summarize(reports: RepoReport[]): Summary {
  const own = reports.filter(isOwnActive);
  return {
    total: reports.length,
    own: own.length,
    average: own.length ? Math.round(own.reduce((s, r) => s + r.score, 0) / own.length) : 0,
    healthy: own.filter((r) => r.score >= 80).length,
    failing: own.filter((r) => r.ci === 'failing').length,
  };
}
