import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { scan, type Snapshot } from '../../lib/doctor/github.ts';
import { isOwnActive, summarize, type RepoReport } from '../../lib/doctor/health.ts';

const DEFAULT_OWNER = 'hexjasur';
const TOKEN_KEY = 'repo-doctor-token';

type Filter = 'own' | 'failing' | 'attention' | 'forks' | 'all';
type Sort = 'score' | 'recent' | 'name';

const FILTERS: [Filter, string, (r: RepoReport) => boolean][] = [
  ['own', 'My projects', isOwnActive],
  ['failing', 'Failing CI', (r) => isOwnActive(r) && r.ci === 'failing'],
  ['attention', 'Needs care', (r) => isOwnActive(r) && r.score < 80],
  ['forks', 'Forks', (r) => r.fork],
  ['all', 'Everything', () => true],
];

const tone = (score: number) => (score >= 80 ? 'good' : score >= 55 ? 'warn' : 'bad');
const CI_LABEL = { passing: 'CI passing', failing: 'CI failing', running: 'CI running', none: 'No CI runs' };

function ago(iso: string) {
  const days = Math.floor((Date.now() - Date.parse(iso)) / 86_400_000);
  if (days < 1) return 'today';
  if (days < 30) return `${days}d ago`;
  if (days < 365) return `${Math.floor(days / 30)}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

function Ring({ score, size = 56 }: { score: number; size?: number }) {
  return (
    <span className={`ring ${tone(score)}`} style={{ width: size, height: size, ['--p' as string]: score }} role="img" aria-label={`Health ${score} of 100`}>
      <span style={{ fontSize: size * 0.3 }}>{score}</span>
    </span>
  );
}

function Card({ repo, onOpen }: { repo: RepoReport; onOpen: () => void }) {
  const problems = repo.findings.filter((f) => !f.ok);
  return (
    <button className="card" onClick={onOpen}>
      <span className="card-head">
        <span className="card-title">
          <strong>{repo.name}</strong>
          <small className="muted">
            {[repo.language, ago(repo.pushedAt), repo.private && 'private', repo.fork && 'fork', repo.archived && 'archived'].filter(Boolean).join(' · ')}
          </small>
        </span>
        <Ring score={repo.score} />
      </span>
      <span className="desc muted">{repo.description ?? 'No description'}</span>
      <span className="chips">
        <span className={`chip ci-${repo.ci}`}>{CI_LABEL[repo.ci]}</span>
        {problems.filter((f) => f.id !== 'ci-green').slice(0, 3).map((f) => (
          <span key={f.id} className={`chip sev-${f.severity}`}>{f.title}</span>
        ))}
      </span>
    </button>
  );
}

function Details({ repo, onClose }: { repo: RepoReport; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  const failed = repo.findings.filter((f) => !f.ok);
  const passed = repo.findings.filter((f) => f.ok);
  return (
    <dialog ref={ref} className="drawer" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()}>
      <div className="drawer-body">
        <header>
          <Ring score={repo.score} size={72} />
          <div>
            <h2>{repo.name}</h2>
            <a href={repo.url} target="_blank" rel="noreferrer">Open on GitHub ↗</a>
          </div>
          <button onClick={() => ref.current?.close()} aria-label="Close">✕</button>
        </header>
        {repo.warnings.map((w) => <p key={w} className="notice">{w}</p>)}
        <h3>To fix ({failed.length})</h3>
        {failed.length === 0 && <p className="muted">Nothing. This repository is in good shape.</p>}
        <ul className="findings">
          {failed.map((f) => (
            <li key={f.id} className={`sev-${f.severity}`}>
              <strong>{f.title}</strong>
              <span className="muted">{f.detail}</span>
            </li>
          ))}
        </ul>
        {repo.workflows.length > 0 && (
          <>
            <h3>Workflows</h3>
            <ul className="runs">
              {repo.workflows.map((w) => (
                <li key={w.workflowId}>
                  <span className={`dot ${w.conclusion ?? 'running'}`} />
                  <a href={w.url} target="_blank" rel="noreferrer">{w.name}</a>
                  <span className="muted">{w.conclusion ?? w.status} · {ago(w.createdAt)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        <h3>Passing ({passed.length})</h3>
        <p className="chips">{passed.map((f) => <span key={f.id} className="chip">✓ {f.title}</span>)}</p>
      </div>
    </dialog>
  );
}

export function App() {
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [owner, setOwner] = useState(DEFAULT_OWNER);
  const [token, setToken] = useState(() => sessionStorage.getItem(TOKEN_KEY) ?? '');
  const [progress, setProgress] = useState<[number, number] | null>(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('own');
  const [sort, setSort] = useState<Sort>('score');
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState<RepoReport | null>(null);
  const scanned = useRef(false);

  useEffect(() => {
    fetch('../snapshot.json')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: Snapshot | null) => {
        // A live scan started before the snapshot arrived wins.
        if (data && !scanned.current) {
          setSnapshot(data);
          setOwner(data.owner);
        }
      })
      .catch(() => {});
  }, []);

  async function run(event: FormEvent) {
    event.preventDefault();
    scanned.current = true;
    setError('');
    setProgress([0, 0]);
    try {
      const secret = token.trim();
      const result = await scan(owner.trim(), { token: secret || undefined, onProgress: (d, t) => setProgress([d, t]) });
      if (secret) sessionStorage.setItem(TOKEN_KEY, secret);
      else sessionStorage.removeItem(TOKEN_KEY);
      setSnapshot(result);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setProgress(null);
    }
  }

  const repos = snapshot?.repos ?? [];
  const summary = useMemo(() => summarize(repos), [repos]);
  const match = FILTERS.find(([id]) => id === filter)![2];
  const visible = repos
    .filter(match)
    .filter((r) => `${r.name} ${r.description ?? ''} ${r.language ?? ''}`.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (sort === 'score' ? a.score - b.score : sort === 'recent' ? b.pushedAt.localeCompare(a.pushedAt) : a.name.localeCompare(b.name)));
  const urgent = repos
    .filter(isOwnActive)
    .flatMap((repo) => repo.findings.filter((f) => !f.ok && f.severity === 'high').map((finding) => ({ repo, finding })))
    .slice(0, 5);

  return (
    <>
      <header className="topbar">
        <a className="brand" href="../">hex<b>lab</b></a>
        <nav>
          <a href="../doctor/" aria-current="page">Repo Doctor</a>
          <a href="../waves/">Wave Lab</a>
          <a href="../text/">Uzbek Text</a>
        </nav>
      </header>
      <main className="wrap">
        <section className="hero">
          <div>
            <h1>Repo Doctor</h1>
            <p className="muted">
              {snapshot
                ? `@${snapshot.owner} · checked ${new Date(snapshot.generatedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}`
                : 'Scan an account to see how its repositories are doing.'}
            </p>
          </div>
          {snapshot && (
            <div className="stats">
              <div className="stat"><Ring score={summary.average} size={84} /><span>average health</span></div>
              <div className="stat"><b>{summary.healthy}<small>/{summary.own}</small></b><span>healthy projects</span></div>
              <div className={`stat ${summary.failing ? 'bad' : ''}`}><b>{summary.failing}</b><span>failing CI</span></div>
              <div className="stat"><b>{summary.total}</b><span>repositories</span></div>
            </div>
          )}
        </section>

        <form className="connect" onSubmit={run}>
          <input aria-label="GitHub user" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="GitHub user" required />
          <input aria-label="GitHub token" type="password" autoComplete="off" value={token} onChange={(e) => setToken(e.target.value)} placeholder="Token (optional, for private repos)" />
          <button className="primary" disabled={!!progress}>{progress ? `Scanning ${progress[0]}/${progress[1] || '…'}` : 'Scan live'}</button>
          <p className="muted">
            The token stays in this tab and is sent only to api.github.com. Use a{' '}
            <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">fine-grained token</a>{' '}
            with read-only Contents and Actions. Without one, GitHub allows about 25 repositories per hour.
          </p>
        </form>
        {error && <p className="notice" role="alert">{error}</p>}

        {urgent.length > 0 && (
          <section className="urgent">
            <h2>Fix first</h2>
            {urgent.map(({ repo, finding }) => (
              <button key={repo.fullName + finding.id} onClick={() => setOpen(repo)}>
                <strong>{repo.name}</strong><span className="muted">{finding.detail}</span>
              </button>
            ))}
          </section>
        )}

        {snapshot && (
          <>
            <div className="toolbar">
              <div className="chips">
                {FILTERS.map(([id, label, test]) => (
                  <button key={id} aria-pressed={filter === id} onClick={() => setFilter(id)}>{label} {repos.filter(test).length}</button>
                ))}
              </div>
              <input type="search" aria-label="Search" placeholder="Search…" value={query} onChange={(e) => setQuery(e.target.value)} />
              <select aria-label="Sort" value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="score">Worst first</option>
                <option value="recent">Recently pushed</option>
                <option value="name">Name</option>
              </select>
            </div>
            <section className="grid">
              {visible.map((repo) => <Card key={repo.fullName} repo={repo} onOpen={() => setOpen(repo)} />)}
              {visible.length === 0 && <p className="muted">Nothing matches.</p>}
            </section>
          </>
        )}
      </main>
      {open && <Details repo={open} onClose={() => setOpen(null)} />}
    </>
  );
}
