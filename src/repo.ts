import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import type { Finding } from './types.js';
import { lintWorkflow } from './workflows.js';

export interface ScanResult {
  root: string;
  workflows: string[];
  findings: Finding[];
}

/** Scan a local repository directory for workflow and hygiene issues. */
export async function scanRepository(root: string): Promise<ScanResult> {
  const findings: Finding[] = [];
  const workflows: string[] = [];
  const workflowsDir = join(root, '.github', 'workflows');

  let entries: string[] = [];
  try {
    entries = await readdir(workflowsDir);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }

  const files = entries.filter((name) => name.endsWith('.yml') || name.endsWith('.yaml')).sort();
  for (const file of files) {
    const content = await readFile(join(workflowsDir, file), 'utf8');
    workflows.push(`.github/workflows/${file}`);
    findings.push(...lintWorkflow(content, `.github/workflows/${file}`));
  }

  if (files.length === 0) {
    findings.push({
      rule: 'missing-ci',
      severity: 'info',
      message: 'no GitHub Actions workflow files found under .github/workflows',
    });
  }

  let hasDependabot = false;
  for (const name of ['dependabot.yml', 'dependabot.yaml']) {
    try {
      await stat(join(root, '.github', name));
      hasDependabot = true;
    } catch {
      // file does not exist
    }
  }
  if (!hasDependabot) {
    findings.push({
      rule: 'missing-dependabot',
      severity: 'info',
      message: 'no .github/dependabot.yml found; dependency updates are manual',
    });
  }

  return { root, workflows, findings };
}
