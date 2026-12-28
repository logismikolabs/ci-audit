#!/usr/bin/env node
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { parseCli, stringFlag } from './args.js';
import type { FlagKind } from './args.js';
import { auditRepository, createGitHubClient, parseRepoRef } from './github.js';
import { scanRepository } from './repo.js';
import { formatMarkdown, formatText, hasFindingAtOrAbove, sortFindings } from './report.js';
import type { AuditReport, Finding, Severity } from './types.js';

const USAGE = `ci-audit <command> [options]

Commands:
  scan [path]              Lint workflows and repository hygiene in a local checkout
  audit <owner/repo> ...   Audit repository settings through the GitHub API
  rules                    List the checks this tool runs

Options:
  --report <file>          Write a Markdown report
  --json <file>            Write machine-readable findings
  --fail-on <level>        error (default), warning, or info
  --token-env <VAR>        Environment variable holding a GitHub token (default: GITHUB_TOKEN)
  --help                   Show this help

Rules:
  unpinned-action, missing-permissions, write-all-permissions, missing-timeout,
  missing-concurrency, script-injection, pull-request-target, invalid-yaml,
  missing-ci, missing-dependabot, branch-protection, required-status-checks,
  required-reviews, actions-disabled, workflow-permissions-write,
  dependabot-alerts-disabled, secret-scanning-disabled, secret-scanning-push-protection`;

const SPEC: Record<string, FlagKind> = {
  help: 'boolean',
  report: 'string',
  json: 'string',
  'fail-on': 'string',
  'token-env': 'string',
};

function severityFlag(flags: Record<string, string | boolean | string[]>): Severity {
  const raw = stringFlag(flags, 'fail-on') ?? 'error';
  if (raw !== 'error' && raw !== 'warning' && raw !== 'info') {
    throw new Error(`--fail-on must be error, warning, or info (got ${raw})`);
  }
  return raw;
}

async function writeOutputs(report: AuditReport, flags: Record<string, string | boolean | string[]>): Promise<void> {
  console.log(formatText(report));
  const reportFile = stringFlag(flags, 'report');
  if (reportFile) {
    await writeFile(resolve(process.cwd(), reportFile), formatMarkdown(report), 'utf8');
    console.log(`report written to ${reportFile}`);
  }
  const jsonFile = stringFlag(flags, 'json');
  if (jsonFile) {
    await writeFile(resolve(process.cwd(), jsonFile), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  }
}

export async function main(argv: string[]): Promise<number> {
  const parsed = parseCli(argv, SPEC);
  const flags = parsed.flags;
  const command = parsed.command;
  if (!command || flags.help === true) {
    console.log(USAGE);
    return 0;
  }
  const failOn = severityFlag(flags);

  if (command === 'rules') {
    console.log(USAGE.split('\n').slice(1).join('\n'));
    return 0;
  }

  if (command === 'scan') {
    const root = parsed.positional[0] ?? '.';
    const scan = await scanRepository(resolve(process.cwd(), root));
    const report: AuditReport = {
      target: root,
      workflows: scan.workflows,
      findings: sortFindings(scan.findings),
    };
    await writeOutputs(report, flags);
    return hasFindingAtOrAbove(report.findings, failOn) ? 1 : 0;
  }

  if (command === 'audit') {
    if (parsed.positional.length === 0) throw new Error('audit needs at least one <owner/repo> argument');
    const tokenEnv = stringFlag(flags, 'token-env') ?? 'GITHUB_TOKEN';
    const token = process.env[tokenEnv];
    if (!token) throw new Error(`Environment variable ${tokenEnv} is not set; it needs a token with repository read access`);
    const client = createGitHubClient({ token });
    const findings: Finding[] = [];
    for (const value of parsed.positional) {
      const target = parseRepoRef(value);
      findings.push(...(await auditRepository(client, target)));
    }
    const report: AuditReport = {
      target: parsed.positional.join(', '),
      findings: sortFindings(findings),
    };
    await writeOutputs(report, flags);
    return hasFindingAtOrAbove(report.findings, failOn) ? 1 : 0;
  }

  throw new Error(`Unknown command ${command}. Run ci-audit --help for usage.`);
}

main(process.argv.slice(2))
  .then((code) => {
    process.exitCode = code;
  })
  .catch((error: unknown) => {
    console.error(`ci-audit: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 2;
  });
