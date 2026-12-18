import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, rmdir } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';

test('health generation uses branch protection status without privileged endpoints', async (t) => {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'repo-health-'));
  const output = path.join(directory, 'health.json');
  const oldArgs = process.argv;
  const oldToken = process.env.GITHUB_TOKEN;
  process.argv = ['node', 'generate-health.mjs', '--org', 'example', '--repos', 'one,two', '--output', output];
  process.env.GITHUB_TOKEN = 'test-token';
  let invalidBranch = false;

  t.mock.method(globalThis, 'fetch', async (url) => {
    const endpoint = new URL(url).pathname.replace('/repos/example/', '');
    const responses = {
      one: { name: 'one', html_url: 'https://github.com/example/one', topics: [] },
      two: { name: 'two', html_url: 'https://github.com/example/two', topics: [] },
      'one/branches/main': { name: 'main', protected: false },
      'one/branches/develop': { name: 'develop', protected: true },
      'two/branches/main': { name: 'main', protected: true },
      'two/branches/develop': null,
      'one/rulesets': [{ id: 1 }],
      'two/rulesets': [],
      'one/pulls': [],
      'two/pulls': [],
      'one/contents/.github/repository.settings.yml': null,
      'two/contents/.github/repository.settings.yml': null,
      'one/contents/.github/workflows/apply-settings-and-rulesets.yml': null,
      'two/contents/.github/workflows/apply-settings-and-rulesets.yml': null,
    };
    assert.ok(Object.hasOwn(responses, endpoint), `Unexpected API request: ${endpoint}`);
    const data = invalidBranch && endpoint === 'one/branches/main' ? { name: 'main' } : responses[endpoint];
    return { status: data === null ? 404 : 200, ok: data !== null, json: async () => data };
  });

  test('health page does not treat an unrelated ruleset as branch protection', async () => {
    class Element {
      constructor() { this.children = []; this.events = {}; this.value = ''; this.checked = false; this.text = ''; }
      setAttribute(name, value) { this[name] = value; }
      appendChild(child) { this.children.push(child); return child; }
      addEventListener(name, callback) { this.events[name] = callback; }
      set textContent(value) { this.text = value; this.children = []; }
      get textContent() { return this.text + this.children.map((child) => child.textContent).join(''); }
    }
    const elements = {};
    const document = {
      getElementById(id) { return elements[id] ||= new Element(); },
      createElement() { return new Element(); },
      createTextNode(text) { const node = new Element(); node.textContent = text; return node; },
    };
    const health = {
      summary: { generatedAt: '2026-01-01T00:00:00Z' },
      repositories: [{
        name: 'example', htmlUrl: 'https://github.com/example/example', main: true, develop: true,
        mainProtected: false, developProtected: true, rulesetCount: 1, issues: [],
      }],
    };
    const html = await readFile(new URL('../static/health.html', import.meta.url), 'utf8');
    const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)[1];
    vm.runInNewContext(script, {
      document, Date, fetch: async () => ({ ok: true, json: async () => health }),
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.match(elements.health.textContent, /main unprotected/);
    assert.match(elements.health.textContent, /develop protected/);
    assert.doesNotMatch(elements.health.textContent, /main ruleset protected/);
  });

  try {
    await import('./generate-health.mjs');
    const result = JSON.parse(await readFile(output, 'utf8'));
    const [one, two] = result.repositories;
    assert.equal(one.mainProtected, false);
    assert.equal(one.developProtected, true);
    assert.ok(one.issues.includes('main-unprotected'));
    assert.equal(two.mainProtected, true);
    assert.equal(two.develop, false);
    assert.ok(two.issues.includes('missing-develop'));
    assert.equal(result.summary.unprotectedMain, 1);
    assert.equal(result.summary.unprotectedDevelop, 0);
    invalidBranch = true;
    await assert.rejects(import('./generate-health.mjs?invalid-branch'), /Missing protection status for branch main/);
  } finally {
    process.argv = oldArgs;
    if (oldToken === undefined) delete process.env.GITHUB_TOKEN;
    else process.env.GITHUB_TOKEN = oldToken;
    await rm(output, { force: true });
    await rmdir(directory);
  }
});
