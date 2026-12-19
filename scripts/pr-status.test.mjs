import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import status from '../static/pr-status.js';
import { normalizePr } from './generate-pr-status.mjs';

const ready = {
  checks: [{ name: 'CI', status: 'COMPLETED', conclusion: 'SUCCESS' }],
  checksState: 'SUCCESS',
  checksIncomplete: false,
  mergeable: 'MERGEABLE',
  mergeState: 'CLEAN',
  review: 'APPROVED',
  autoMerge: false,
  queuePosition: null,
};

test('distinguishes actionable, waiting and unknown PRs', () => {
  assert.equal(status.assess(ready).label, 'Ready: merge manually?');
  assert.equal(status.assess({ ...ready, autoMerge: true }).label, 'Auto-merge enabled');
  assert.equal(status.assess({ ...ready, queuePosition: 2 }).label, 'In merge queue');
  assert.equal(status.assess({ ...ready, review: 'REVIEW_REQUIRED' }).label, 'Review required');
  assert.equal(status.assess({ ...ready, mergeState: 'BLOCKED' }).group, 'action');
  assert.equal(status.assess({ ...ready, mergeable: 'CONFLICTING' }).label, 'Resolve conflicts');
  assert.equal(status.assess({ ...ready, mergeState: 'UNKNOWN' }).group, 'unknown');
  assert.equal(status.assess({ ...ready, stale: true, autoMerge: true }).group, 'unknown');
  assert.equal(status.assess(null).group, 'unknown');
});

test('failed and cancelled checks take priority over auto-merge', () => {
  const check = (conclusion) => [{ name: 'CI', status: 'COMPLETED', conclusion }];
  assert.equal(status.assess({ ...ready, autoMerge: true, checks: check('FAILURE') }).label, 'Investigate failed checks');
  assert.equal(status.assess({ ...ready, autoMerge: true, checksState: 'FAILURE', checks: check('CANCELLED') }).label, 'Investigate cancelled checks');
  assert.equal(status.assess({ ...ready, autoMerge: true, checks: [{ name: 'CI', status: 'IN_PROGRESS' }] }).group, 'waiting');
  assert.equal(status.assess({ ...ready, checksIncomplete: true }).group, 'unknown');
  assert.equal(status.assess({ ...ready, checks: [], checksState: null }).group, 'unknown');
  assert.equal(status.assess({ ...ready, checks: [{ name: 'CI', status: 'COMPLETED', conclusion: null }] }).group, 'unknown');
});

test('live reviews distinguish reported approval from effective policy', () => {
  const reviews = [
    { user: { login: 'a' }, state: 'APPROVED' },
    { user: { login: 'a' }, state: 'COMMENTED' },
    { user: { login: 'b' }, state: 'CHANGES_REQUESTED' },
    { user: { login: 'b' }, state: 'DISMISSED' },
  ];
  assert.equal(status.reviewFromRest(reviews), 'APPROVED_REPORTED');
  assert.equal(status.reviewLabel({ review: status.reviewFromRest(reviews), live: true }), 'Approval reported');
  assert.equal(status.reviewFromRest(reviews.slice(0, 3)), 'CHANGES_REQUESTED');
});

test('snapshot preserves check conclusions and incomplete lists', () => {
  const pr = normalizePr({
    number: 42, updatedAt: '2026-01-01T00:00:00Z', isDraft: false,
    reviewDecision: 'APPROVED', mergeable: 'MERGEABLE', mergeStateStatus: 'UNSTABLE',
    repository: { name: 'example' }, autoMergeRequest: { enabledAt: '2026-01-01T00:00:00Z' }, mergeQueueEntry: null,
    commits: { nodes: [{ commit: { oid: 'abc', statusCheckRollup: {
      state: 'FAILURE', contexts: { pageInfo: { hasNextPage: true }, nodes: [
        { __typename: 'CheckRun', name: 'CI', status: 'COMPLETED', conclusion: 'CANCELLED', detailsUrl: 'https://github.com/x/y' },
        { __typename: 'StatusContext', context: 'legacy', state: 'FAILURE', targetUrl: null },
      ] },
    } } }] },
  });
  assert.equal(pr.repo, 'example');
  assert.equal(pr.checksIncomplete, true);
  assert.equal(pr.autoMerge, true);
  assert.equal(status.assess(pr).label, 'Investigate failed checks');
});

test('activity table filters snapshot results and updates an individual PR live', async () => {
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.value = ''; this.checked = false; this.text = ''; }
    setAttribute(name, value) { this[name] = value; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(name, callback) { this.events[name] = callback; }
    focus() {}
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return this.text + this.children.map((child) => child.textContent).join(''); }
  }
  const elements = {};
  const document = {
    getElementById(id) { return elements[id] ||= new Element('div'); },
    createElement(tag) { return new Element(tag); },
    createTextNode(text) { const node = new Element('#text'); node.textContent = text; return node; },
  };
  elements['pr-action-filter'] = new Element('select');
  elements['pr-action-filter'].value = 'all';
  const pull = {
    number: 1, title: 'Test PR', state: 'open', created_at: '2025-12-01T10:30:00Z', updated_at: '2026-01-01T00:00:00Z',
    repository_url: 'https://api.github.com/repos/winccoa-tools-pack/demo',
    html_url: 'https://github.com/winccoa-tools-pack/demo/pull/1', user: { login: 'test' },
    labels: [{ name: 'dependencies' }, { name: 'Needs Review' }],
  };
  const unlabeled = { ...pull, number: 2, title: 'No labels', labels: undefined };
  const snapshot = { generatedAt: '2026-01-01T00:00:00Z', prs: [{ ...ready, repo: 'demo', number: 1, autoMerge: true }] };
  const branches = { generatedAt: '2026-01-01T00:00:00Z', repositories: [
    { name: 'demo', url: 'https://github.com/winccoa-tools-pack/demo', archived: true, branches: {
      main: { exists: true, sha: 'abcdef123', runs: [
        { name: 'CI', event: 'workflow_dispatch', status: 'completed', conclusion: 'failure', url: 'https://github.com/winccoa-tools-pack/demo/actions/runs/1' },
      ] },
      develop: { exists: false },
    } },
    { name: 'other', url: 'https://github.com/winccoa-tools-pack/other', archived: false, branches: {
      main: { exists: true, sha: '123456789', runs: [] },
      develop: { exists: true, sha: 'abcdef123', runs: [
        { name: 'Tests', event: 'push', status: 'queued', conclusion: null, url: 'https://github.com/winccoa-tools-pack/other/actions/runs/2' },
      ] },
    } },
  ] };
  function fetch(url) {
    let data;
    if (url === 'branch-ci.json') data = branches;
    else if (url === 'pr-status.json') data = snapshot;
    else if (url.includes('/pulls/1/reviews')) data = [{ user: { login: 'reviewer' }, state: 'APPROVED' }];
    else if (url.includes('/pulls/1')) data = { state: 'open', head: { sha: 'abc' }, mergeable: true, mergeable_state: 'unstable', auto_merge: null };
    else if (url.includes('/check-runs')) data = { check_runs: [{ name: 'CI', status: 'completed', conclusion: 'cancelled' }] };
    else if (url.includes('/commits/abc/status')) data = { statuses: [] };
    else if (url.includes('/orgs/')) data = [];
    else if (url.includes('/search/commits')) data = { items: [] };
    else data = { total_count: 2, items: [pull, unlabeled] };
    return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
  }
  const html = await readFile(new URL('../static/activity.html', import.meta.url), 'utf8');
  const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
  vm.runInNewContext(script, { document, fetch, PrStatus: status, sessionStorage: { getItem() {}, setItem() {} }, URL, Date, Promise });
  const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve)); };
  await flush();
  assert.match(elements['branch-ci'].textContent, /CI \(workflow_dispatch\): failure/);
  assert.match(elements['branch-ci'].textContent, /Branch missing/);
  assert.match(elements['branch-ci'].textContent, /No workflow run on this commit/);
  assert.match(elements['branch-ci'].textContent, /Tests \(push\): queued/);
  assert.match(elements['branch-ci'].textContent, /archived/);
  assert.match(elements['branch-ci-info'].textContent, /normally daily/);
  elements['branch-ci-filter'].value = 'demo';
  elements['branch-ci-filter'].events.input();
  assert.equal(elements['branch-ci-count'].textContent, '(1 of 2)');
  assert.doesNotMatch(elements['branch-ci'].textContent, /Tests \(push\): queued/);
  assert.match(elements['open-prs'].textContent, /Auto-merge enabled/);
  assert.match(elements['open-prs'].textContent, /Created/);
  assert.ok(elements['open-prs'].textContent.includes(new Date(pull.created_at).toLocaleString()));
  assert.match(elements['open-prs'].textContent, /dependencies/);
  assert.match(elements['open-prs'].textContent, /Needs Review/);
  elements['pr-filter'].value = 'NEEDS REVIEW';
  elements['pr-filter'].events.input();
  assert.equal(elements['open-pr-count'].textContent, '(1 of 2)');
  assert.doesNotMatch(elements['open-prs'].textContent, /No labels/);
  elements['pr-filter'].value = '';
  elements['pr-filter'].events.input();
  elements['pr-action-filter'].value = 'waiting';
  elements['pr-action-filter'].events.change();
  assert.equal(elements['open-pr-count'].textContent, '(1 of 2)');
  function findButton(element) {
    if (element.tag === 'button' && element.text === 'Update') return element;
    for (const child of element.children) { const found = findButton(child); if (found) return found; }
  }
  findButton(elements['open-prs']).events.click();
  await flush();
  assert.equal(elements['open-pr-count'].textContent, '(0 of 2)');
  elements['pr-action-filter'].value = 'action';
  elements['pr-action-filter'].events.change();
  assert.match(elements['open-prs'].textContent, /Investigate cancelled checks/);
  assert.match(elements['open-prs'].textContent, /Approval reported/);
});

test('activity table hides only release branches and reports lookup errors', async () => {
  class Element {
    constructor(tag) { this.tag = tag; this.children = []; this.events = {}; this.value = ''; this.checked = false; this.text = ''; }
    setAttribute(name, value) { this[name] = value; }
    appendChild(child) { this.children.push(child); return child; }
    addEventListener(name, callback) { this.events[name] = callback; }
    focus() {}
    set textContent(value) { this.text = value; this.children = []; }
    get textContent() { return this.text + this.children.map((child) => child.textContent).join(''); }
  }
  const elements = {};
  const document = {
    getElementById(id) { return elements[id] ||= new Element('div'); },
    createElement(tag) { return new Element(tag); },
    createTextNode(text) { const node = new Element('#text'); node.textContent = text; return node; },
  };
  elements['pr-action-filter'] = new Element('select');
  elements['pr-action-filter'].value = 'all';
  const makePr = (number, title, author) => ({
    number, title, state: 'open', updated_at: '2026-01-01T00:00:00Z',
    repository_url: 'https://api.github.com/repos/winccoa-tools-pack/demo',
    html_url: `https://github.com/winccoa-tools-pack/demo/pull/${number}`, user: { login: author },
  });
  const release = makePr(1, 'Release', 'human');
  const feature = makePr(2, 'Release feature', 'human');
  const bot = makePr(3, 'Dependency', 'dependabot[bot]');
  release.created_at = '2025-01-01T10:00:00Z';
  feature.created_at = '2026-01-01T10:00:00Z';
  let failLookup = false;
  function fetch(url) {
    let data;
    if (url === 'branch-ci.json') return Promise.resolve({ ok: false, status: 503 });
    else if (url === 'pr-status.json') data = { generatedAt: '2026-01-01T00:00:00Z', prs: [] };
    else if (url.includes('/pulls/1')) data = { head: { ref: 'release/v1.1.5' } };
    else if (url.includes('/pulls/2')) data = { head: { ref: 'feature/release-notes' } };
    else if (url.includes('/search/issues') && decodeURIComponent(url).includes('head:release/')) {
      if (failLookup) return Promise.resolve({ ok: false, status: 500, headers: { get() {} } });
      data = { total_count: 2, items: [release, feature] };
    } else if (url.includes('/search/issues')) data = { total_count: 3, items: [release, feature, bot] };
    else if (url.includes('/search/commits')) data = { items: [] };
    else if (url.includes('/orgs/')) data = [];
    else throw new Error(`Unexpected request: ${url}`);
    return Promise.resolve({ ok: true, json: () => Promise.resolve(data) });
  }
  const html = await readFile(new URL('../static/activity.html', import.meta.url), 'utf8');
  assert.match(html, /id="hide-releases" type="checkbox"/);
  const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
  vm.runInNewContext(script, { document, fetch, PrStatus: status, sessionStorage: { getItem() {}, setItem() {} }, URL, Date, Promise });
  const flush = async () => { for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve)); };
  await flush();
  assert.match(elements['branch-ci-info'].textContent, /Branch snapshot unavailable: HTTP 503/);
  assert.equal(elements['open-pr-count'].textContent, '(3 of 3)');
  function getTable() { return elements['open-prs'].children[0].children[0]; }
  function sortBy(index) { getTable().children[0].children[0].children[index].children[0].events.click(); }
  function rowTitles() { return getTable().children[1].children.map((row) => row.children[1].textContent); }
  sortBy(5);
  assert.equal(getTable().children[0].children[0].children[5]['aria-sort'], 'descending');
  assert.deepEqual(rowTitles(), ['#2 Release feature', '#1 Release', '#3 Dependency']);
  sortBy(5);
  assert.equal(getTable().children[0].children[0].children[5]['aria-sort'], 'ascending');
  assert.deepEqual(rowTitles(), ['#1 Release', '#2 Release feature', '#3 Dependency']);
  sortBy(1);
  assert.deepEqual(rowTitles(), ['#3 Dependency', '#1 Release', '#2 Release feature']);
  sortBy(1);
  assert.deepEqual(rowTitles(), ['#2 Release feature', '#1 Release', '#3 Dependency']);
  elements['hide-releases'].checked = true;
  elements['hide-releases'].events.change();
  await flush();
  assert.equal(elements['open-pr-count'].textContent, '(2 of 3)');
  assert.deepEqual(rowTitles(), ['#2 Release feature', '#3 Dependency']);
  assert.doesNotMatch(elements['open-prs'].textContent, /#1 Release/);
  assert.match(elements['open-prs'].textContent, /#2 Release feature/);
  elements['hide-bots'].checked = true;
  elements['hide-bots'].events.change();
  assert.equal(elements['open-pr-count'].textContent, '(1 of 3)');
  elements['hide-releases'].checked = false;
  elements['hide-releases'].events.change();
  assert.equal(elements['open-pr-count'].textContent, '(2 of 3)');
  failLookup = true;
  elements['hide-releases'].checked = true;
  elements['hide-releases'].events.change();
  await flush();
  assert.equal(elements['hide-releases'].checked, false);
  assert.equal(elements['hide-releases'].disabled, false);
  assert.equal(elements['open-pr-count'].textContent, '(2 of 3)');
  assert.match(elements['release-filter-info'].textContent, /Could not filter release PRs: GitHub API answered 500/);
});
