import type { AuditReport, Finding, Severity } from './types.js';

const SEVERITY_ORDER: Record<Severity, number> = { info: 0, warning: 1, error: 2 };

export function countBySeverity(findings: { severity: Severity }[]): Record<Severity, number> {
  const counts: Record<Severity, number> = { error: 0, warning: 0, info: 0 };
  for (const finding of findings) counts[finding.severity] += 1;
  return counts;
}

export function hasFindingAtOrAbove(findings: { severity: Severity }[], level: Severity): boolean {
  const threshold = SEVERITY_ORDER[level];
  return findings.some((finding) => SEVERITY_ORDER[finding.severity] >= threshold);
}

export function sortFindings(findings: Finding[]): Finding[] {
  return [...findings].sort((a, b) => {
    const severity = SEVERITY_ORDER[b.severity] - SEVERITY_ORDER[a.severity];
    if (severity !== 0) return severity;
    const rule = a.rule.localeCompare(b.rule);
    if (rule !== 0) return rule;
    return a.message.localeCompare(b.message);
  });
}

export function formatText(report: AuditReport): string {
  const counts = countBySeverity(report.findings);
  const lines: string[] = [];
  lines.push(
    `ci-audit ${report.target}: ${report.findings.length} findings ` +
      `(${counts.error} errors, ${counts.warning} warnings, ${counts.info} info)`,
  );
  for (const finding of report.findings) {
    lines.push(`  ${finding.severity.toUpperCase().padEnd(7)} ${finding.rule}  ${finding.message}`);
  }
  if (report.findings.length === 0) lines.push('  No findings.');
  return lines.join('\n');
}

export function formatMarkdown(report: AuditReport): string {
  const counts = countBySeverity(report.findings);
  const lines: string[] = [];
  lines.push('# ci-audit report', '');
  lines.push(`- Target: \`${report.target}\``);
  if (report.workflows) lines.push(`- Workflow files scanned: ${report.workflows.length}`);
  lines.push(
    `- Findings: ${report.findings.length} (${counts.error} errors, ${counts.warning} warnings, ${counts.info} info)`,
  );
  lines.push('');

  if (report.findings.length === 0) {
    lines.push('No findings.');
    return lines.join('\n');
  }

  for (const severity of ['error', 'warning', 'info'] as const) {
    const group = report.findings.filter((finding) => finding.severity === severity);
    if (group.length === 0) continue;
    lines.push(`## ${severity === 'error' ? 'Errors' : severity === 'warning' ? 'Warnings' : 'Info'} (${group.length})`, '');
    for (const finding of group) {
      const location = finding.file ? ` (${finding.file}${finding.job ? `, job ${finding.job}` : ''})` : '';
      lines.push(`- \`${finding.rule}\`${location}: ${finding.message.replace(/\|/g, '\\|')}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
