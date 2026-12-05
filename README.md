# DORA Major Incident Assessment Tool

A decision-making tool that helps assess whether an incident qualifies as a major incident under the Digital Operational Resilience Act (DORA).

**Live version:** <https://m-d-johnson.github.io/dora-major-incident-tool/>

## Overview

This tool implements a flowchart-based decision process to determine if an incident should be classified as:

- A major security incident
- A major operational incident
- Not a major incident

The questions follow Commission Delegated Regulation (EU) 2024/1772, which sets out the criteria for classifying ICT-related incidents under DORA (Regulation (EU) 2022/2554).

## Features

- Interactive decision flowchart
- Progress indicator for the six materiality thresholds
- Decision history tracking, with a timestamp (including time zone) for each answer
- Copy decision log to clipboard
- Clear visual feedback, with colour-coded questions and outcomes
- Screen-reader support (ARIA labels and live announcements)

Everything runs in your browser. Answers are kept in memory only: nothing is stored or sent anywhere, and the history is cleared when you reload the page or start a new assessment.

## How to Use

1. Open the [live version](https://m-d-johnson.github.io/dora-major-incident-tool/), or open `index.html` in a web browser
2. Answer the questions presented in the flowchart
3. Follow the decision path based on your answers
4. Review the outcome and required actions
5. Use the "Copy Log" button to save your assessment

## Decision Paths

The assessment starts with a gate question on whether the incident affects critical services (Article 6), then asks whether there has been successful, malicious and unauthorised access that may result in data losses (Article 9(5)(b)). If neither of those ends the assessment, it asks about six materiality thresholds:

1. Clients, financial counterparts and transactions (Article 9(1))
2. Reputational impact (Article 9(2))
3. Duration and service downtime (Article 9(3))
4. Geographical spread (Article 9(4))
5. Economic impact (Article 9(6))
6. Data losses (Article 9(5)(a))

The tool includes several decision paths:

1. **Direct Not Major**: When the incident doesn't affect critical services
2. **Major Security Incident**: When there's been a successful, malicious and unauthorised access that may result in data losses
3. **Major Operational Incident**: When 2 or more of the six materiality thresholds are met
4. **Not Major**: When fewer than 2 materiality thresholds are met

The "not major" outcome also reminds you about recurring incidents (Article 8(2)), which may need to be reclassified as major.

## Technical Details

- Built with vanilla JavaScript
- No runtime dependencies (npm is only used for linting and testing)
- Self-contained HTML/CSS/JS files
- Uses modern browser APIs (Clipboard API)
- Hosted on GitHub Pages, served straight from the root of the `main` branch (`.nojekyll` turns off Jekyll processing)

## Project Structure

| Path | Purpose |
| --- | --- |
| `index.html` | The page, including its CSS |
| `assessment.js` | The flowchart definition and the classification logic (no DOM access, so it can be tested under Node) |
| `script.js` | The page behaviour: renders the current question and history, and wires up the buttons |
| `404.html` | Custom "page not found" page used by GitHub Pages |
| `server.js` | Optional local development server (Node.js, no dependencies) |
| `test/` | Tests, run with Node's built-in test runner |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are |
| `eslint.config.mjs`, `package.json` | Lint configuration |
| `.github/workflows/lint.yml` | CI workflow that runs the linter and the tests (see [Continuous integration](#continuous-integration)) |

To change the questions, thresholds or outcomes, edit the `flowchart` object at the top of `assessment.js`.

`assessment.js` is a classic script rather than an ES module so that `index.html` still works when opened straight from disk (browsers refuse to load ES modules from `file://`). In the browser it defines `window.DoraAssessment`, which `script.js` uses; under Node it is a CommonJS module.

## Running Locally

You can run this tool locally using any HTTP server. For example:

```bash
# Using Python 3
python3 -m http.server 8080

# Using Node.js
npx http-server -p 8080

# Using the included server.js script (recommended)
node server.js
```

Run these commands from the root of the repository. The included `server.js` script will automatically find an available port if the default port (8080) is in use.

Then open your browser and navigate to the URL shown in the console (typically `http://localhost:8080`).

## Linting

JavaScript is linted with [ESLint](https://eslint.org/) using its recommended rules (see `eslint.config.mjs`). You need Node.js 20.19 or later in the 20.x line, 22.13 or later in the 22.x line, or 24 or later (the versions ESLint 10 supports).

```bash
npm install
npm run lint
```

The [lint workflow](.github/workflows/lint.yml) runs the same check on every push to `main` and on every pull request.

## Testing

The tests use Node's built-in test runner (`node:test`), so they need no extra dependencies and run offline. They cover:

- the classification rules from Delegated Regulation (EU) 2024/1772, by walking the real flowchart (including every combination of the six materiality thresholds)
- the structure of the flowchart (every answer leads somewhere, every question is reachable, the threshold figures)
- the page wiring in `script.js`, loaded with a minimal fake DOM
- the local development server in `server.js`

```bash
npm install
npm test           # Node.js 20 or later
npm run coverage   # with a coverage report; needs Node.js 22.8 or later
```

The `test` job in the [lint workflow](.github/workflows/lint.yml) runs `npm run coverage`, which fails if line coverage drops below 97%.

## Continuous integration

There are two CI jobs in the [lint workflow](.github/workflows/lint.yml): `eslint` and `test`. Nothing in CI builds or publishes the site: GitHub Pages serves the root of `main` directly.

- **Pushes to `main` and pull requests from branches in this repository** run on the homelab self-hosted runner pool (runner label `dora-runners`). The runner image is minimal, so each job installs Node.js itself with `actions/setup-node`.
- **Pull requests from forks** always run on GitHub-hosted `ubuntu-latest` runners, so code from outside this repository never runs on the homelab. The workflow has no `pull_request_target`, `issue_comment` or `workflow_run` triggers.

The repository variable `CI_RUNS_ON` is a kill switch. To move every job back to GitHub-hosted runners (for example if the homelab is down):

```bash
gh variable set CI_RUNS_ON -R m-d-johnson/dora-major-incident-tool -b ubuntu-latest
```

To go back to the homelab pool:

```bash
gh variable delete CI_RUNS_ON -R m-d-johnson/dora-major-incident-tool
```

## References

- [Commission Delegated Regulation (EU) 2024/1772](https://eur-lex.europa.eu/eli/reg_del/2024/1772/), on the criteria for classifying ICT-related incidents
- [Joint Committee final report on the draft RTS on classification of major incidents](https://www.esma.europa.eu/sites/default/files/2024-01/JC_2023_83_-_Final_Report_on_draft_RTS_on_classification_of_major_incidents_and_significant_cyber_threats.pdf)

## Licence

[MIT](LICENSE)
