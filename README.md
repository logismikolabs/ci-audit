<p align="center">
  <img src="./assets/social-preview.svg" alt="ci-audit by Logismiko Labs: GitHub Actions and repository hygiene scanner" width="100%" />
</p>

# ci-audit

> Repository and CI hygiene scanner: lint GitHub Actions workflows for unpinned actions, missing permissions, timeouts, concurrency and script injection, and audit repository settings through the GitHub API.

<p align="center">
  <img src="https://img.shields.io/badge/TypeScript-7.0-3178C6?logo=typescript&logoColor=white" alt="TypeScript 7.0" />
  <img src="https://img.shields.io/badge/Rules-18-0D9488" alt="18 rules" />
  <img src="https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=node.js&logoColor=white" alt="Node.js >= 20" />
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-MIT-0D9488" alt="License: MIT" /></a>
  <a href="https://github.com/logismikolabs"><img src="https://img.shields.io/badge/by-Logismiko_Labs-0B1220?logo=github&logoColor=2DD4BF" alt="by Logismiko Labs" /></a>
  <a href="https://github.com/logismikolabs/ci-audit/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/logismikolabs/ci-audit/ci.yml?branch=main" alt="CI" /></a>
  <a href="https://www.npmjs.com/package/@logismikolabs/ci-audit"><img src="https://img.shields.io/npm/v/@logismikolabs/ci-audit?label=npm" alt="npm version" /></a>
  <a href="https://github.com/logismikolabs/ci-audit/releases"><img src="https://img.shields.io/github/v/release/logismikolabs/ci-audit" alt="Latest release" /></a>
</p>

<p align="center">
  <a href="https://logismikolabs.github.io/ci-audit/"><img src="https://img.shields.io/badge/Documentation-334155?style=for-the-badge" alt="Documentation" /></a>
  <a href="#quick-start"><img src="https://img.shields.io/badge/Quick_Start-0F766E?style=for-the-badge" alt="Quick Start" /></a>
  <a href="#rules"><img src="https://img.shields.io/badge/Rules-334155?style=for-the-badge" alt="Rules" /></a>
  <a href="#library"><img src="https://img.shields.io/badge/Library-334155?style=for-the-badge" alt="Library" /></a>
</p>

`ci-audit` is a TypeScript CLI and library with two halves:

- **`scan`** reads a local checkout, parses every workflow file under `.github/workflows/`, and reports concrete fixes for workflow hardening.
- **`audit`** asks the GitHub REST API about one or more repositories: branch protection, required checks, Actions permissions, default workflow token permissions, Dependabot alerts, and secret scanning.

## Rules

| Rule | Severity | Applies to | Meaning |
| --- | --- | --- | --- |
| `unpinned-action` | warning / error | workflow | `uses: owner/repo@v7` uses a movable tag (warning); a branch ref or missing `@ref` is an error. A 40-character commit SHA passes |
| `missing-permissions` | warning | workflow | No top-level `permissions` block; add `permissions: contents: read` |
| `write-all-permissions` | error | workflow | `permissions: write-all` grants the job more than it usually needs |
| `missing-timeout` | warning | job | Job has no `timeout-minutes`; a hung step can run for the six-hour default |
| `missing-concurrency` | info | workflow | `push` or `pull_request` workflow without a `concurrency` group |
| `script-injection` | error | step | Untrusted input such as `github.event.issue.title` is interpolated into `run:` |
| `pull-request-target` | warning | workflow | Uses `pull_request_target`; do not check out and run untrusted PR code with secrets |
| `invalid-yaml` | error | workflow | The workflow file does not parse |
| `missing-ci` | info | repo | No workflow files under `.github/workflows` |
| `missing-dependabot` | info | repo | No `.github/dependabot.yml` |
| `branch-protection` | warning | repo | Default branch is not protected |
| `required-status-checks` | warning | repo | Branch protection does not require status checks |
| `required-reviews` | info | repo | Branch protection does not require reviews |
| `actions-disabled` | warning | repo | GitHub Actions is disabled |
| `workflow-permissions-write` | warning | repo | Default workflow token permissions are read-write |
| `dependabot-alerts-disabled` | warning | repo | Dependabot alerts are disabled |
| `secret-scanning-disabled` | warning | repo | Secret scanning is not enabled |
| `secret-scanning-push-protection` | info | repo | Push protection is not enabled |

## Installation

Install from npm:

```bash
npm install -D @logismikolabs/ci-audit
```

Or run it without installing it first:

```bash
npx @logismikolabs/ci-audit --help
```

Or run directly from source:

```bash
git clone https://github.com/logismikolabs/ci-audit.git
cd ci-audit
npm install
npm run build
node dist/cli.js --help
```

The package publishes a `ci-audit` bin when installed.

## GitHub Actions

```yaml
- uses: logismikolabs/ci-audit@v0.1.0
  with:
    args: scan . --report ci-audit.md
```

`args` is passed straight to the `ci-audit` CLI, and `version` selects the npm release to run (default `latest`).

## Quick start

Scan the current repository:

```bash
ci-audit scan . --report ci-audit.md
```

Audit repositories on GitHub (needs a token in `GITHUB_TOKEN`, or pass `--token-env`):

```bash
export GITHUB_TOKEN=...
ci-audit audit logismikolabs/tokencheck logismikolabs/promptcheck --report ci-audit.md
```

By default the command exits `1` when any error-level finding exists. `--fail-on warning` makes warnings fail too. Exit code `2` means a usage, token, or API error.

## Token permissions

The GitHub audit reads repository metadata and settings. Use a token that has read access to the repositories you audit and the settings endpoints:

- Classic token: `repo` scope for private repositories, `public_repo` for public ones.
- Fine-grained token: `Administration: read` (branch protection, workflow permissions), `Actions: read`, `Dependabot alerts: read`, and `Metadata: read`.

Settings endpoints return `403` when the token or plan cannot read them (for example branch protection on a repository you do not administer). Those cases are reported as `info` notes rather than failures so the audit still completes.

## Library

```ts
import { lintWorkflow, scanRepository, auditRepository, createGitHubClient } from '@logismikolabs/ci-audit';

const findings = lintWorkflow(workflowYaml, '.github/workflows/ci.yml');
const scan = await scanRepository(process.cwd());
const client = createGitHubClient({ token: process.env.GITHUB_TOKEN! });
const repoFindings = await auditRepository(client, { owner: 'logismikolabs', repo: 'tokencheck' });
```

Exports: `lintWorkflow`, `lintWorkflowObject`, `scanRepository`, `auditRepository`, `createGitHubClient`, `parseRepoRef`, `formatText`, `formatMarkdown`, `countBySeverity`, `sortFindings`, `hasFindingAtOrAbove`, plus the `Finding`, `AuditReport`, `GitHubClient`, `RepoRef`, and `ScanResult` types.

## Limits, stated plainly

- Workflow checks are static and conservative. They do not execute workflows, inspect action inputs, or verify that a pinned SHA belongs to the action's official repository.
- A tag ref is reported as a warning even though it is common practice; pin to a commit SHA if you want the check to pass.
- `script-injection` matches known untrusted GitHub context paths; it cannot follow values passed through expressions or environment variables built elsewhere.
- The GitHub audit reads a fixed set of settings. It does not check rulesets, environments, organisation policies, or secret scanning alert counts.
- Local scanning reads `.github/workflows` and the dependabot config only; other repository configuration is not examined.

## Ecosystem

- [Documentation site](https://logismikolabs.github.io/ci-audit/): features, workflow, and quick start.
- Writing: [The architecture review checklist](https://logismikolabs.com/writing/architecture-review-checklist.html) and [The post-launch checklist](https://logismikolabs.com/writing/post-launch-checklist.html).
- [Logismiko Labs](https://github.com/logismikolabs): the other open-source tools and standards from this studio.
- Need help fixing what these checks find? See [Logismiko Labs services](https://logismikolabs.com/#services).

## Development

```bash
npm run typecheck
npm run typecheck:tests
npm run build
npm test
```

## Changelog

See [CHANGELOG.md](./CHANGELOG.md) for release history.

## License

MIT © [logismikolabs](https://github.com/logismikolabs)

---

<p align="center">
  <a href="https://github.com/logismikolabs">
    <img src="./assets/logismikolabs.jpg" alt="Logismiko Labs: Measured tools for shipping software." width="560" />
  </a>
</p>
<p align="center">
  Built and maintained by <a href="https://github.com/logismikolabs"><strong>Logismiko Labs</strong></a> · <a href="mailto:logismikolabs@gmail.com">logismikolabs@gmail.com</a>
</p>
