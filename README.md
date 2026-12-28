# ci-audit

> Repository and CI hygiene scanner: lint GitHub Actions workflows for unpinned actions, missing permissions, timeouts, concurrency and script injection, and audit repository settings through the GitHub API.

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

## Install and run from source

```bash
git clone https://github.com/logismikolabs/ci-audit.git
cd ci-audit
npm install
npm run build
node dist/cli.js --help
```

The package publishes a `ci-audit` bin when installed.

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
import { lintWorkflow, scanRepository, auditRepository, createGitHubClient } from 'ci-audit';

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

## Development

```bash
npm run typecheck
npm run typecheck:tests
npm run build
npm test
```

## License

[MIT](./LICENSE) Copyright (c) 2026 [logismikolabs](https://github.com/logismikolabs)
