// Usage:
//   npm run doctor -- <user>                      print a report
//   npm run doctor -- <user> --json <file>        write a snapshot (public repositories only)
//   add --private to include private repositories (needs GITHUB_TOKEN)
import { writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { scan } from '../lib/doctor/github.ts';
import { isOwnActive, summarize } from '../lib/doctor/health.ts';

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { json: { type: 'string' }, private: { type: 'boolean', default: false } },
});
const owner = positionals[0];
if (!owner) {
  console.error('Usage: npm run doctor -- <github-user> [--json file] [--private]');
  process.exit(2);
}

const snapshot = await scan(owner, { token: process.env.GITHUB_TOKEN || undefined });
// A published snapshot must never leak private repositories by accident.
if (!values.private) snapshot.repos = snapshot.repos.filter((r) => !r.private);

if (values.json) {
  await writeFile(values.json, JSON.stringify(snapshot));
  console.log(`Wrote ${snapshot.repos.length} repositories to ${values.json}`);
} else {
  const s = summarize(snapshot.repos);
  console.log(`${owner}: average ${s.average}/100, ${s.healthy}/${s.own} healthy, ${s.failing} failing CI\n`);
  for (const repo of snapshot.repos.filter(isOwnActive).sort((a, b) => a.score - b.score)) {
    const problems = repo.findings.filter((f) => !f.ok).map((f) => f.title);
    console.log(`${String(repo.score).padStart(3)}  ${repo.name.padEnd(30)} ${problems.join(', ') || 'all good'}`);
  }
}
