import type { Finding } from './types.js';
import { isRecord } from './workflows.js';

export interface GitHubClient {
  token: string;
  apiBase: string;
  fetchImpl: typeof fetch;
}

export interface RepoRef {
  owner: string;
  repo: string;
}

interface ApiResponse {
  status: number;
  body: unknown;
}

export function createGitHubClient(options: {
  token: string;
  apiBase?: string;
  fetchImpl?: typeof fetch;
}): GitHubClient {
  return {
    token: options.token,
    apiBase: (options.apiBase ?? 'https://api.github.com').replace(/\/+$/, ''),
    fetchImpl: options.fetchImpl ?? fetch,
  };
}

async function request(client: GitHubClient, path: string): Promise<ApiResponse> {
  const response = await client.fetchImpl(`${client.apiBase}${path}`, {
    headers: {
      accept: 'application/vnd.github+json',
      authorization: `Bearer ${client.token}`,
      'x-github-api-version': '2022-11-28',
      'user-agent': 'ci-audit',
    },
  });
  const text = await response.text();
  let body: unknown;
  if (text !== '') {
    try {
      body = JSON.parse(text) as unknown;
    } catch {
      body = text;
    }
  }
  return { status: response.status, body };
}

/** Audit one repository's settings through the GitHub REST API. */
export async function auditRepository(client: GitHubClient, target: RepoRef): Promise<Finding[]> {
  const findings: Finding[] = [];
  const repo = `${target.owner}/${target.repo}`;

  const meta = await request(client, `/repos/${repo}`);
  if (meta.status === 404) throw new Error(`Repository ${repo} not found or not accessible with this token`);
  if (meta.status === 401 || meta.status === 403) {
    throw new Error(`GitHub API refused ${repo}: HTTP ${meta.status}`);
  }
  const metaRecord = isRecord(meta.body) ? meta.body : {};
  const branch = typeof metaRecord.default_branch === 'string' ? metaRecord.default_branch : 'main';

  const protection = await request(client, `/repos/${repo}/branches/${encodeURIComponent(branch)}/protection`);
  if (protection.status === 404) {
    findings.push({
      rule: 'branch-protection',
      severity: 'warning',
      message: `${repo}: default branch "${branch}" has no branch protection`,
    });
  } else if (protection.status === 403) {
    findings.push({
      rule: 'branch-protection',
      severity: 'info',
      message: `${repo}: branch protection could not be read (HTTP 403); check token permissions or the plan`,
    });
  } else if (protection.status === 200 && isRecord(protection.body)) {
    if (!isRecord(protection.body.required_status_checks)) {
      findings.push({
        rule: 'required-status-checks',
        severity: 'warning',
        message: `${repo}: branch protection does not require status checks to pass`,
      });
    }
    if (!isRecord(protection.body.required_pull_request_reviews)) {
      findings.push({
        rule: 'required-reviews',
        severity: 'info',
        message: `${repo}: branch protection does not require pull request reviews`,
      });
    }
  }

  const actions = await request(client, `/repos/${repo}/actions/permissions`);
  if (actions.status === 200 && isRecord(actions.body) && actions.body.enabled === false) {
    findings.push({
      rule: 'actions-disabled',
      severity: 'warning',
      message: `${repo}: GitHub Actions is disabled`,
    });
  }

  const workflowPermissions = await request(client, `/repos/${repo}/actions/permissions/workflow`);
  if (
    workflowPermissions.status === 200 &&
    isRecord(workflowPermissions.body) &&
    workflowPermissions.body.default_workflow_permissions === 'write'
  ) {
    findings.push({
      rule: 'workflow-permissions-write',
      severity: 'warning',
      message: `${repo}: default workflow token permissions are read-write; set them to read`,
    });
  }

  const alerts = await request(client, `/repos/${repo}/vulnerability-alerts`);
  if (alerts.status === 404) {
    findings.push({
      rule: 'dependabot-alerts-disabled',
      severity: 'warning',
      message: `${repo}: Dependabot alerts are disabled`,
    });
  } else if (alerts.status === 403) {
    findings.push({
      rule: 'dependabot-alerts-disabled',
      severity: 'info',
      message: `${repo}: Dependabot alerts status could not be read (HTTP 403)`,
    });
  }

  if (isRecord(metaRecord.security_and_analysis)) {
    const analysis = metaRecord.security_and_analysis;
    if (isRecord(analysis.secret_scanning) && analysis.secret_scanning.status !== 'enabled') {
      findings.push({
        rule: 'secret-scanning-disabled',
        severity: 'warning',
        message: `${repo}: secret scanning is not enabled`,
      });
    }
    if (
      isRecord(analysis.secret_scanning_push_protection) &&
      analysis.secret_scanning_push_protection.status !== 'enabled'
    ) {
      findings.push({
        rule: 'secret-scanning-push-protection',
        severity: 'info',
        message: `${repo}: secret scanning push protection is not enabled`,
      });
    }
  }

  return findings;
}

export function parseRepoRef(value: string): RepoRef {
  const parts = value.trim().split('/');
  if (parts.length !== 2 || !parts[0]?.trim() || !parts[1]?.trim()) {
    throw new Error(`Repository must be written as owner/repo (got ${value})`);
  }
  return { owner: parts[0].trim(), repo: parts[1].trim() };
}
