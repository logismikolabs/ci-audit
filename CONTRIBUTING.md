# Contributing to ci-audit

Thank you for your interest in contributing to `ci-audit`!

## Development Setup

1. Ensure Node.js `>= 20.0.0` is installed.
2. Run:

```bash
npm install
npm run typecheck
npm run typecheck:tests
npm run build
npm test
```

## Adding a Feature or Fix

- **Workflow rules:** implement static checks in `src/workflows.ts` with fixtures in `tests/ci-audit.test.ts`; keep rule ids stable because scripts pass them to `--fail-on` and read them in reports.
- **Repository scan:** local repo checks live in `src/repo.ts`; GitHub API checks and response handling live in `src/github.ts`.
- **Docs site:** update `docs/index.html` when rules or flags change; keep version strings and install commands in sync with `package.json` and the latest GitHub Release.
- **Style:** never use em dashes (`U+2014`) in prose, comments, or documentation. Always run `npm run typecheck`, `npm run build`, and `npm test` before opening a PR.
