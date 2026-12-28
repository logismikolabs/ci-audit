import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { auditRepository, createGitHubClient, parseRepoRef } from '../src/github.js';
import { scanRepository } from '../src/repo.js';
import { formatMarkdown, formatText, hasFindingAtOrAbove } from '../src/report.js';
import { lintWorkflow } from '../src/workflows.js';

const goodWorkflow = [
  'name: CI',
  'on:',
  '  push:',
  '    branches: [main]',
  '  pull_request:',
  'permissions:',
  '  contents: read',
  'concurrency:',
  '  group: ci-${{ github.ref }}',
  '  cancel-in-progress: true',
  'jobs:',
  '  test:',
  '    runs-on: ubuntu-latest',
  '    timeout-minutes: 10',
  '    steps:',
  '      - uses: actions/checkout@0123456789abcdef0123456789abcdef01234567',
  '      - run: npm test',
].join('\n');

function rules(content: string): string[] {
  return lintWorkflow(content, 'ci.yml').map((finding) => finding.rule);
}

describe('workflow linting', () => {
  it('accepts a workflow with pinned actions, permissions, timeout and concurrency', () => {
    expect(lintWorkflow(goodWorkflow, 'ci.yml')).toEqual([]);
  });

  it('flags unpinned tags and missing refs', () => {
    const tag = goodWorkflow.replace('actions/checkout@0123456789abcdef0123456789abcdef01234567', 'actions/checkout@v7');
    const tagFindings = lintWorkflow(tag, 'ci.yml');
    expect(tagFindings).toHaveLength(1);
    expect(tagFindings[0]?.rule).toBe('unpinned-action');
    expect(tagFindings[0]?.severity).toBe('warning');

    const noRef = goodWorkflow.replace('actions/checkout@0123456789abcdef0123456789abcdef01234567', 'actions/checkout');
    const noRefFindings = lintWorkflow(noRef, 'ci.yml');
    expect(noRefFindings[0]?.rule).toBe('unpinned-action');
    expect(noRefFindings[0]?.severity).toBe('error');
  });

  it('flags missing permissions, missing timeouts and missing concurrency', () => {
    const minimal = [
      'name: CI',
      'on: push',
      'jobs:',
      '  build:',
      '    runs-on: ubuntu-latest',
      '    steps:',
      '      - run: npm test',
    ].join('\n');
    const found = rules(minimal);
    expect(found).toContain('missing-permissions');
    expect(found).toContain('missing-timeout');
    expect(found).toContain('missing-concurrency');
    expect(hasFindingAtOrAbove(lintWorkflow(minimal, 'ci.yml'), 'warning')).toBe(true);
  });

  it('flags write-all permissions', () => {
    const writeAll = goodWorkflow.replace('permissions:\n  contents: read', 'permissions: write-all');
    const findings = lintWorkflow(writeAll, 'ci.yml');
    expect(findings.some((finding) => finding.rule === 'write-all-permissions' && finding.severity === 'error')).toBe(true);
  });

  it('flags untrusted expressions in run steps', () => {
    const injection = goodWorkflow.replace(
      '      - run: npm test',
      '      - run: echo "${{ github.event.issue.title }}"',
    );
    const findings = lintWorkflow(injection, 'ci.yml');
    expect(findings.some((finding) => finding.rule === 'script-injection' && finding.severity === 'error')).toBe(true);

    const headCommit = goodWorkflow.replace(
      '      - run: npm test',
      '      - run: echo "${{ github.event.head_commit.message }}"',
    );
    const workflowRun = goodWorkflow.replace(
      '      - run: npm test',
      '      - run: echo "${{ github.event.workflow_run.head_branch }}"',
    );
    expect(rules(headCommit)).toContain('script-injection');
    expect(rules(workflowRun)).toContain('script-injection');
  });

  it('notes pull_request_target workflows', () => {
    const target = goodWorkflow.replace('  pull_request:', '  pull_request_target:');
    expect(rules(target)).toContain('pull-request-target');
  });

  it('reports invalid YAML as a finding', () => {
    const findings = lintWorkflow('name: [unclosed', 'broken.yml');
    expect(findings[0]?.rule).toBe('invalid-yaml');
    expect(findings[0]?.severity).toBe('error');
  });
});

describe('local repository scan', () => {
  it('scans workflows and notes a missing dependabot config', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ci-audit-'));
    try {
      const workflowsDir = join(root, '.github', 'workflows');
      await mkdir(workflowsDir, { recursive: true });
      await writeFile(join(workflowsDir, 'ci.yml'), goodWorkflow, 'utf8');

      const scan = await scanRepository(root);
      expect(scan.workflows).toEqual(['.github/workflows/ci.yml']);
      expect(scan.findings.map((finding) => finding.rule)).toEqual(['missing-dependabot']);

      await writeFile(join(root, '.github', 'dependabot.yml'), 'version: 2\n', 'utf8');
      const withDependabot = await scanRepository(root);
      expect(withDependabot.findings).toEqual([]);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  it('notes when no workflows exist', async () => {
    const root = await mkdtemp(join(tmpdir(), 'ci-audit-'));
    try {
      const scan = await scanRepository(root);
      expect(scan.findings.map((finding) => finding.rule).sort()).toEqual(['missing-ci', 'missing-dependabot']);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe('GitHub API audit', () => {
  it('parses owner/repo arguments', () => {
    expect(parseRepoRef('logismikolabs/tokencheck')).toEqual({ owner: 'logismikolabs', repo: 'tokencheck' });
    expect(parseRepoRef(' logismikolabs/tokencheck ')).toEqual({ owner: 'logismikolabs', repo: 'tokencheck' });
    expect(() => parseRepoRef('not-a-repo')).toThrow('owner/repo');
    expect(() => parseRepoRef(' / ')).toThrow('owner/repo');
  });

  it('reports repository setting findings from API responses', async () => {
    const responses = new Map<string, { status: number; body?: unknown }>([
      [
        '/repos/o/r',
        {
          status: 200,
          body: {
            default_branch: 'main',
            security_and_analysis: {
              secret_scanning: { status: 'disabled' },
              secret_scanning_push_protection: { status: 'disabled' },
            },
          },
        },
      ],
      ['/repos/o/r/branches/main/protection', { status: 404 }],
      ['/repos/o/r/actions/permissions', { status: 200, body: { enabled: true } }],
      ['/repos/o/r/actions/permissions/workflow', { status: 200, body: { default_workflow_permissions: 'write' } }],
      ['/repos/o/r/vulnerability-alerts', { status: 404 }],
    ]);

    const fakeFetch = (async (input: string | URL | Request) => {
      const path = new URL(String(input)).pathname;
      const entry = responses.get(path) ?? { status: 404 };
      if (entry.body === undefined) return new Response(null, { status: entry.status });
      return new Response(JSON.stringify(entry.body), {
        status: entry.status,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;

    const client = createGitHubClient({ token: 'test-token', fetchImpl: fakeFetch });
    const findings = await auditRepository(client, { owner: 'o', repo: 'r' });
    const rulesFound = findings.map((finding) => finding.rule).sort();
    expect(rulesFound).toEqual([
      'branch-protection',
      'dependabot-alerts-disabled',
      'secret-scanning-disabled',
      'secret-scanning-push-protection',
      'workflow-permissions-write',
    ]);
  });

  it('reports missing status checks when protection exists without them', async () => {
    const responses = new Map<string, { status: number; body?: unknown }>([
      ['/repos/o/r', { status: 200, body: { default_branch: 'main' } }],
      ['/repos/o/r/branches/main/protection', { status: 200, body: { required_pull_request_reviews: { required_approving_review_count: 1 } } }],
      ['/repos/o/r/actions/permissions', { status: 200, body: { enabled: true } }],
      ['/repos/o/r/actions/permissions/workflow', { status: 200, body: { default_workflow_permissions: 'read' } }],
      ['/repos/o/r/vulnerability-alerts', { status: 204 }],
    ]);
    const fakeFetch = (async (input: string | URL | Request) => {
      const path = new URL(String(input)).pathname;
      const entry = responses.get(path) ?? { status: 404 };
      if (entry.body === undefined) return new Response(null, { status: entry.status });
      return new Response(JSON.stringify(entry.body), { status: entry.status });
    }) as typeof fetch;

    const client = createGitHubClient({ token: 'test-token', fetchImpl: fakeFetch });
    const findings = await auditRepository(client, { owner: 'o', repo: 'r' });
    expect(findings.map((finding) => finding.rule)).toEqual(['required-status-checks']);
  });

  it('throws when the repository is not accessible', async () => {
    const client = createGitHubClient({
      token: 't',
      fetchImpl: (async () => new Response('{}', { status: 404 })) as typeof fetch,
    });
    await expect(auditRepository(client, { owner: 'o', repo: 'missing' })).rejects.toThrow('not found');
  });
});

describe('reports', () => {
  it('renders text and markdown reports', () => {
    const report = {
      target: 'owner/repo',
      findings: [
        { rule: 'missing-permissions', severity: 'warning' as const, message: 'workflow has no top-level permissions', file: '.github/workflows/ci.yml' },
        { rule: 'script-injection', severity: 'error' as const, message: 'untrusted input in run:', file: '.github/workflows/ci.yml', job: 'test' },
      ],
    };
    const text = formatText(report);
    expect(text).toContain('ci-audit owner/repo: 2 findings');
    expect(text).toContain('ERROR');
    expect(formatMarkdown(report)).toContain('# ci-audit report');
    expect(formatMarkdown(report)).toContain('`script-injection` (.github/workflows/ci.yml, job test)');
  });
});
