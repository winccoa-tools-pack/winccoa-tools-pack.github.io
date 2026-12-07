/* eslint-env node */

import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const org = process.argv.find((value, index) => process.argv[index - 1] === '--org') || 'winccoa-tools-pack';
const output = process.argv.find((value, index) => process.argv[index - 1] === '--output') || 'static/health.json';
const reposArg = process.argv.find((value, index) => process.argv[index - 1] === '--repos') || '';
const token = process.env.GITHUB_TOKEN;

if (!token) {
  throw new Error('GITHUB_TOKEN is required');
}

const api = 'https://api.github.com';
const headers = {
  Accept: 'application/vnd.github+json',
  Authorization: `Bearer ${token}`,
  'X-GitHub-Api-Version': '2022-11-28',
};

async function request(path) {
  const response = await fetch(api + path, { headers });
  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`${response.status} ${path}: ${await response.text()}`);
  }
  return response.json();
}

function parseSettings(text) {
  if (!text) return null;
  const description = text.match(/^description:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '') || '';
  const defaultBranch = text.match(/^default_branch:\s*(.+)$/m)?.[1]?.trim().replace(/^['"]|['"]$/g, '') || '';
  const lines = text.split(/\r?\n/);
  const topicIndex = lines.findIndex((line) => /^topics:\s*$/.test(line));
  const topics = [];
  if (topicIndex >= 0) {
    for (let index = topicIndex + 1; index < lines.length; index++) {
      const line = lines[index];
      if (/^[^\s#]/.test(line)) break;
      const match = line.match(/^\s+-\s+(.+)$/);
      if (match) topics.push(match[1].trim().replace(/^['"]|['"]$/g, ''));
    }
  }
  return { description, defaultBranch, topics };
}

async function getSettings(repo) {
  const response = await request(`/repos/${org}/${repo}/contents/.github/repository.settings.yml`);
  if (!response?.content) return null;
  const text = Buffer.from(response.content, 'base64').toString('utf8');
  return parseSettings(text);
}

async function getFailedPrs(repo) {
  const pulls = await request(`/repos/${org}/${repo}/pulls?state=open&per_page=100`) || [];
  const failed = [];
  for (const pr of pulls) {
    const checkRuns = await request(`/repos/${org}/${repo}/commits/${pr.head.sha}/check-runs?per_page=100`);
    const combined = await request(`/repos/${org}/${repo}/commits/${pr.head.sha}/status`);
    const failedRuns = (checkRuns?.check_runs || []).filter((check) =>
      ['failure', 'timed_out', 'cancelled', 'action_required', 'startup_failure'].includes(check.conclusion)).map((check) => check.name);
    const failedStatuses = (combined?.statuses || []).filter((status) => ['failure', 'error'].includes(status.state)).map((status) => status.context);
    const failedChecks = [...new Set([...failedRuns, ...failedStatuses])];
    if (failedChecks.length) {
      failed.push({ number: pr.number, title: pr.title, author: pr.user?.login || '', url: pr.html_url, failedChecks });
    }
  }
  return { openCount: pulls.length, failed };
}

let reposResponse;
if (reposArg) {
  const names = reposArg.split(',').map((name) => name.trim()).filter(Boolean);
  reposResponse = await Promise.all(names.map((name) => request(`/repos/${org}/${name}`)));
} else {
  reposResponse = await request(`/orgs/${org}/repos?type=public&sort=full_name&per_page=100`);
}
const repositories = [];

for (const repo of (reposResponse || []).filter(Boolean)) {
  if (repo.archived) continue;

  const [branches, rulesets, mainProtection, developProtection, settings, prs] = await Promise.all([
    request(`/repos/${org}/${repo.name}/branches?per_page=100`),
    request(`/repos/${org}/${repo.name}/rulesets?includes_parents=true`),
    request(`/repos/${org}/${repo.name}/branches/main/protection`),
    request(`/repos/${org}/${repo.name}/branches/develop/protection`),
    getSettings(repo.name),
    getFailedPrs(repo.name),
  ]);

  const branchNames = (branches || []).map((branch) => branch.name);
  const actualTopics = repo.topics || [];
  const desiredTopics = settings?.topics || [];
  const descriptionMismatch = Boolean(settings?.description && repo.description !== settings.description);
  const topicsMismatch = settings && (
    desiredTopics.some((topic) => !actualTopics.includes(topic)) ||
    actualTopics.some((topic) => !desiredTopics.includes(topic))
  );
  const defaultMismatch = Boolean(settings?.defaultBranch && repo.default_branch !== settings.defaultBranch);
  const mainProtected = Boolean(mainProtection);
  const developProtected = Boolean(developProtection);
  const rulesetCount = (rulesets || []).length;
  const settingsWorkflow = await request(`/repos/${org}/${repo.name}/contents/.github/workflows/apply-settings-and-rulesets.yml`) !== null;

  const issues = [];
  if (!branchNames.includes('main')) issues.push('missing-main');
  if (!branchNames.includes('develop')) issues.push('missing-develop');
  if (!settings) issues.push('missing-repository-settings');
  if (!settingsWorkflow) issues.push('missing-settings-workflow');
  if (descriptionMismatch) issues.push('description-mismatch');
  if (topicsMismatch) issues.push('topics-mismatch');
  if (defaultMismatch) issues.push('default-branch-mismatch');
  if (branchNames.includes('main') && !mainProtected && rulesetCount === 0) issues.push('main-unprotected');
  if (branchNames.includes('develop') && !developProtected && rulesetCount === 0) issues.push('develop-unprotected');
  if (prs.failed.length) issues.push('failed-prs');

  repositories.push({
    name: repo.name,
    htmlUrl: repo.html_url,
    defaultBranch: repo.default_branch,
    desiredDefaultBranch: settings?.defaultBranch || '',
    description: repo.description || '',
    desiredDescription: settings?.description || '',
    topics: actualTopics,
    desiredTopics,
    main: branchNames.includes('main'),
    develop: branchNames.includes('develop'),
    mainProtected,
    developProtected,
    rulesetCount,
    settingsFile: Boolean(settings),
    settingsWorkflow,
    openPrCount: prs.openCount,
    failedPrCount: prs.failed.length,
    failedPrs: prs.failed,
    issues,
  });
}

const summary = {
  generatedAt: new Date().toISOString(),
  repositories: repositories.length,
  missingMain: repositories.filter((repo) => !repo.main).length,
  missingDevelop: repositories.filter((repo) => !repo.develop).length,
  missingSettings: repositories.filter((repo) => !repo.settingsFile).length,
  missingSettingsWorkflow: repositories.filter((repo) => !repo.settingsWorkflow).length,
  unprotectedMain: repositories.filter((repo) => repo.main && !repo.mainProtected && repo.rulesetCount === 0).length,
  unprotectedDevelop: repositories.filter((repo) => repo.develop && !repo.developProtected && repo.rulesetCount === 0).length,
  descriptionMismatch: repositories.filter((repo) => repo.issues.includes('description-mismatch')).length,
  topicsMismatch: repositories.filter((repo) => repo.issues.includes('topics-mismatch')).length,
  reposWithFailedPrs: repositories.filter((repo) => repo.failedPrCount > 0).length,
  failedPrCount: repositories.reduce((sum, repo) => sum + repo.failedPrCount, 0),
};

const outputDirectory = path.dirname(output);
await mkdir(outputDirectory, { recursive: true });
await writeFile(output, JSON.stringify({ summary, repositories }, null, 2));

console.log(`Wrote ${output}: ${summary.repositories} repositories, ${summary.failedPrCount} failed PRs`);
