# AGENTS.md

A static, single-page browser tool that walks through Commission Delegated Regulation (EU)
2024/1772 to decide whether an incident is a major incident under DORA. Vanilla HTML, CSS and
JavaScript with no runtime dependencies; GitHub Pages serves the root of `main` as it is.

## Layout

| Path | What |
| --- | --- |
| `index.html` | The page, including its CSS |
| `assessment.js` | The `flowchart` object (questions, thresholds, outcomes) and the classification logic. A classic script with no DOM access: `window.DoraAssessment` in the browser, a CommonJS module under Node (for the tests) |
| `script.js` | The DOM wiring only: renders questions, history and outcomes using `window.DoraAssessment` |
| `404.html` | GitHub Pages' "page not found" page |
| `server.js` | Optional local dev server (Node, no dependencies; finds a free port from 8080) |
| `.nojekyll` | Makes GitHub Pages serve the files without Jekyll |
| `test/` | Tests with Node's built-in runner (`*.test.mjs`): `assessment.test.mjs` (the classification logic against the Regulation), `page.test.mjs` (loads both scripts into a fake DOM and clicks through), `server.test.mjs` (the dev server, no sockets) |
| `eslint.config.mjs`, `package.json` | ESLint setup and the npm scripts; npm is used only for linting and testing |
| `.github/workflows/lint.yml` | CI on Node 22: the `eslint` job (`npm ci`, `npm run lint`) and the `test` job (`npm ci`, `npm run coverage`) |

To change the questions, thresholds or outcomes, edit the `flowchart` object in `assessment.js`.
`index.html` must load `assessment.js` before `script.js`. Keep the article references
(Articles 6, 8(2), 9(1)–9(6)) and the README's "Decision Paths" section in step with it.

## Build, test, lint

There is no build step.

```bash
npm ci             # Node 20.19+, 22.13+ or 24+ (ESLint 10); or npm install
npm run lint       # ESLint recommended rules: script.js and assessment.js as browser scripts, server.js as CommonJS
npm test           # node --test: finds test/*.test.mjs; Node 20+, offline, no credentials
npm run coverage   # what CI runs: coverage of the root *.js files, fails below 97% lines; Node 22.8+
npm start          # or node server.js: serves on port 8080, or the next free port if it's busy
```

The tests cover the decision logic, the page wiring (in a fake DOM) and the dev server. Still
check behaviour by hand in a browser: every decision path, the progress indicator, the history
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

**Cloud-ready.** Editing, linting, the tests and running the local server need only Node and
the npm registry, which the Claude Code cloud VM has; no setup hook is needed. Use the VM's
Chrome to check the page.
