import { parseAllDocuments } from 'yaml';
import type { Finding } from './types.js';

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function triggersOf(workflow: Record<string, unknown>): string[] {
  const on = workflow.on ?? workflow.true;
  if (typeof on === 'string') return [on];
  if (Array.isArray(on)) return on.filter((item): item is string => typeof item === 'string');
  if (isRecord(on)) return Object.keys(on);
  return [];
}

const UNTRUSTED =
  /github\.(?:head_ref|event\.(?:issue|pull_request|comment|review|discussion)\.(?:title|body)|event\.pull_request\.head\.(?:ref|label)|event\.head_commit\.(?:message|author\.(?:name|email))|event\.workflow_run\.(?:head_branch|display_title)|event\.pages\[\d+\]\.page_name)/;
const EXPRESSION = /\$\{\{([\s\S]*?)\}\}/g;

function lintRun(run: string, file: string, job: string, step: number): Finding[] {
  const findings: Finding[] = [];
  for (const match of run.matchAll(EXPRESSION)) {
    const expression = match[1] ?? '';
    if (UNTRUSTED.test(expression)) {
      findings.push({
        rule: 'script-injection',
        severity: 'error',
        file,
        job,
        message: `step ${step} in job "${job}" interpolates untrusted input (\${{${expression.trim()}}}) into run:; pass it through an env: variable instead`,
      });
      break;
    }
  }
  return findings;
}

function lintUses(uses: string, file: string, job: string, step: number): Finding[] {
  if (uses.startsWith('./') || uses.startsWith('docker://')) return [];
  const at = uses.lastIndexOf('@');
  if (at === -1) {
    return [
      {
        rule: 'unpinned-action',
        severity: 'error',
        file,
        job,
        message: `step ${step} in job "${job}" uses ${uses} without a ref; pin to a full commit SHA`,
      },
    ];
  }
  const ref = uses.slice(at + 1);
  if (/^[0-9a-f]{40}$/i.test(ref)) return [];
  const isTag = /^v?\d+(?:\.\d+)*$/.test(ref);
  return [
    {
      rule: 'unpinned-action',
      severity: isTag ? 'warning' : 'error',
      file,
      job,
      message: isTag
        ? `step ${step} in job "${job}" uses ${uses}; a tag can move, pin to the commit SHA`
        : `step ${step} in job "${job}" uses ${uses}@${ref}; a branch ref can move, pin to a commit SHA`,
    },
  ];
}

/** Lint a parsed workflow object (the result of parsing one YAML document). */
export function lintWorkflowObject(workflow: Record<string, unknown>, file: string): Finding[] {
  const findings: Finding[] = [];

  if (!('permissions' in workflow)) {
    findings.push({
      rule: 'missing-permissions',
      severity: 'warning',
      file,
      message: 'workflow has no top-level permissions; add "permissions: contents: read"',
    });
  } else if (workflow.permissions === 'write-all') {
    findings.push({
      rule: 'write-all-permissions',
      severity: 'error',
      file,
      message: 'workflow grants "permissions: write-all"; scope the token to the permissions each job needs',
    });
  }

  const triggers = triggersOf(workflow);
  if ((triggers.includes('push') || triggers.includes('pull_request')) && workflow.concurrency === undefined) {
    findings.push({
      rule: 'missing-concurrency',
      severity: 'info',
      file,
      message: 'workflow triggers on push or pull_request without a concurrency group; superseded runs keep running',
    });
  }
  if (triggers.includes('pull_request_target')) {
    findings.push({
      rule: 'pull-request-target',
      severity: 'warning',
      file,
      message: 'workflow uses pull_request_target; do not check out and run untrusted pull request code with repository secrets',
    });
  }

  const jobs = workflow.jobs;
  if (isRecord(jobs)) {
    for (const [jobId, jobValue] of Object.entries(jobs)) {
      if (!isRecord(jobValue)) continue;
      if (jobValue['timeout-minutes'] === undefined) {
        findings.push({
          rule: 'missing-timeout',
          severity: 'warning',
          file,
          job: jobId,
          message: `job "${jobId}" has no timeout-minutes; a hung step can run for the six-hour default`,
        });
      }
      const steps = jobValue.steps;
      if (!Array.isArray(steps)) continue;
      steps.forEach((step, index) => {
        if (!isRecord(step)) return;
        const stepNumber = index + 1;
        if (typeof step.uses === 'string') findings.push(...lintUses(step.uses, file, jobId, stepNumber));
        if (typeof step.run === 'string') findings.push(...lintRun(step.run, file, jobId, stepNumber));
      });
    }
  }

  return findings;
}

/** Parse and lint one workflow YAML file. Invalid YAML is reported as a finding. */
export function lintWorkflow(content: string, file: string): Finding[] {
  const findings: Finding[] = [];
  let documents;
  try {
    documents = parseAllDocuments(content);
  } catch (error) {
    return [
      {
        rule: 'invalid-yaml',
        severity: 'error',
        file,
        message: `cannot parse workflow: ${error instanceof Error ? error.message : String(error)}`,
      },
    ];
  }

  for (const document of documents) {
    if (document.errors.length > 0) {
      const message = document.errors[0]?.message ?? 'invalid YAML';
      findings.push({ rule: 'invalid-yaml', severity: 'error', file, message: `cannot parse workflow: ${message}` });
      continue;
    }
    const value = document.toJS() as unknown;
    if (isRecord(value)) findings.push(...lintWorkflowObject(value, file));
  }

  return findings;
}
