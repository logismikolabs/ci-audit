# Changelog

All notable changes to this project will be documented in this file.

## 0.1.0 - 2026-12-28

- Initial release of `ci-audit`: static GitHub Actions workflow linting for unpinned actions, permissions, timeouts, concurrency, script injection, `pull_request_target`, and invalid YAML, plus local notes for missing workflows and Dependabot configuration.
- GitHub REST API audit for branch protection, required status checks and reviews, Actions state, default workflow permissions, Dependabot alerts, secret scanning, and push protection.
- Severity sorting, Markdown and JSON reports, `--fail-on`, owner/repo parsing, and a typed library surface with an injectable fetch.
