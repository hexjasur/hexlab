# hexlab

Three small tools that run entirely in the browser.

![Wave Lab, double slit scene](docs/wave-lab.png)

| Tool | What it does |
| --- | --- |
| **Repo Doctor** (`/doctor/`) | Scores every GitHub repository: CI status per workflow, committed build output, env files, missing tests, README and license. |
| **Wave Lab** (`/waves/`) | A 3D pool driven by a finite-difference solver for the 2D wave equation. Draw walls, run a double slit, cross the CFL limit. |
| **Uzbek Text** (`/text/`) | Converts between Cyrillic, current Latin and the reformed Latin alphabet. Also a [standalone package](packages/uzbek-text). |

## Run

Requires Node.js 22.18 or newer.

```bash
npm install
npm run dev
npm test
npm run build
```

## Repo Doctor

The published page shows a snapshot of **public** repositories, rebuilt by GitHub Actions every six hours.

To see private repositories, paste a [fine-grained token](https://github.com/settings/personal-access-tokens/new)
with read-only **Contents** and **Actions** access (all repositories) and press *Scan live*.
The token is kept in `sessionStorage` for that tab and sent only to `api.github.com`.
Note that all GitHub Pages sites of one account share an origin, so use a short-lived, read-only token.

It also works from the terminal:

```bash
GITHUB_TOKEN=... npm run doctor -- hexjasur --private
```

### How the score works

Each check has a weight; the score is the share of applicable weight that passes.

| Check | Weight |
| --- | --- |
| Workflows passing on the default branch | 20 |
| README, tests, no committed build output, no env files | 15 each |
| License (public only), CI workflow | 10 each |
| Description, `.gitignore`, pushed within a year | 5 each |

Tests are detected by file name, so tests written inline (common in Rust) are not seen.
Forks and archived repositories are listed but left out of the average.

## Deploy

Push to `master`, then set **Settings → Pages → Source** to **GitHub Actions**.

## License

MIT
