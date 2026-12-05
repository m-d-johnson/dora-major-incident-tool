# AGENTS.md

A static, single-page browser tool that walks through Commission Delegated Regulation (EU)
2024/1772 to decide whether an incident is a major incident under DORA. Vanilla HTML, CSS and
JavaScript with no runtime dependencies; GitHub Pages serves the root of `main` as it is.

## Layout

| Path | What |
| --- | --- |
| `index.html` | The page, including its CSS |
| `script.js` | The `flowchart` object (questions, thresholds, outcomes) and all page logic |
| `404.html` | GitHub Pages' "page not found" page |
| `server.js` | Optional local dev server (Node, no dependencies; finds a free port from 8080) |
| `.nojekyll` | Makes GitHub Pages serve the files without Jekyll |
| `eslint.config.mjs`, `package.json` | ESLint setup; npm is used only for linting |
| `.github/workflows/lint.yml` | CI: `npm ci` and `npm run lint` on Node 22 |

To change the questions, thresholds or outcomes, edit the `flowchart` object at the top of
`script.js`. Keep the article references (Articles 6, 8(2), 9(1)–9(6)) and the README's
"Decision Paths" section in step with it.

## Build, test, lint

There is no build step and no automated tests.

```bash
npm ci          # Node 20.19+, 22.13+ or 24+ (ESLint 10)
npm run lint    # ESLint recommended rules: script.js as a browser script, server.js as CommonJS
node server.js  # serve locally, then open the URL it prints (usually http://localhost:8080)
```

Check behaviour by hand in a browser: every decision path, the progress indicator, the history
timestamps and "Copy Log".

## Conventions

- Keep it dependency-free at runtime: no frameworks, bundlers or CDN scripts. `script.js` is a
  classic (non-module) script loaded by `index.html`.
- Nothing is stored or sent anywhere; answers live in memory only. Don't add storage, analytics or
  network calls.
- Keep the accessibility features (ARIA labels, live announcements) working when changing the UI.
- British English in the UI and docs.
- Commit messages: short imperative sentences (`Add ESLint, fix server.js port retry…`); CI
  changes are prefixed `CI:`.

## Working rules

- Change things on a branch and open a pull request; don't push to `main`. **Merging to `main`
  publishes the site:** GitHub Pages serves the root of `main` directly, so every file there
  (this one included) is public on the live site.
- Never commit secrets, tokens, `.env` files or private keys.
- In Claude Code cloud sessions use `gh api` (REST) rather than `gh pr` / `gh issue`: the GitHub
  proxy blocks GraphQL.

## Environment

**Cloud-ready.** Editing, linting and running the local server need only Node and the npm
registry, which the Claude Code cloud VM has; no setup hook is needed. Use the VM's Chrome to
check the page.
