# Security Policy

## Supported versions

Only the latest release receives security fixes.

| Version | Supported |
| --- | --- |
| 0.1.0 | Yes |
| < 0.1.0 | No |

## Reporting a vulnerability

Please **do not** open a public issue for security problems. Use
[GitHub private vulnerability reporting](https://github.com/logismikolabs/ci-audit/security/advisories/new),
or email logismikolabs@gmail.com if you cannot use GitHub reporting.
You get an acknowledgement, and fixes are coordinated before any
public disclosure.

## Scope notes

`ci-audit` reads workflow files and repository configuration from disk,
and in `audit` mode sends the token from an environment variable to the
GitHub REST API. Reports are welcome for issues such as the token leaking
into logs, reports, or error messages; unsafe parsing of hostile YAML
workflows; and API responses that cause crashes or hangs.

Out of scope: vulnerabilities in GitHub, GitHub Actions, or the actions a
workflow references, and the permission scope of tokens you supply.
