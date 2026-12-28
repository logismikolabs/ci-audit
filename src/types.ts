export type Severity = 'error' | 'warning' | 'info';

export interface Finding {
  rule: string;
  severity: Severity;
  message: string;
  /** File path relative to the repository root, for local workflow findings. */
  file?: string;
  /** Job id, when the finding belongs to a job. */
  job?: string;
}

export interface AuditReport {
  target: string;
  findings: Finding[];
  /** Workflow files scanned locally, when scanning a repository directory. */
  workflows?: string[];
}
