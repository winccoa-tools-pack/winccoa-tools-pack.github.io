import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

const query = `
  query($query: String!, $cursor: String) {
    search(query: $query, type: ISSUE, first: 25, after: $cursor) {
      issueCount
      pageInfo { hasNextPage endCursor }
      nodes {
        ... on PullRequest {
          number updatedAt isDraft reviewDecision mergeable mergeStateStatus
          repository { name }
          autoMergeRequest { enabledAt }
          mergeQueueEntry { position }
          commits(last: 1) {
            nodes { commit {
              oid
              statusCheckRollup {
                state
                contexts(first: 100) {
                  pageInfo { hasNextPage }
                  nodes {
                    __typename
                    ... on CheckRun { name status conclusion detailsUrl }
                    ... on StatusContext { context state targetUrl }
                  }
                }
              }
            } }
          }
        }
      }
    }
  }
`;

export function normalizePr(pr) {
  const commit = pr.commits.nodes[0]?.commit;
  const rollup = commit?.statusCheckRollup;
  return {
    repo: pr.repository.name,
    number: pr.number,
    updatedAt: pr.updatedAt,
    sha: commit?.oid || null,
    draft: pr.isDraft,
    review: pr.reviewDecision,
    mergeable: pr.mergeable,
    mergeState: pr.mergeStateStatus,
    autoMerge: Boolean(pr.autoMergeRequest),
    queuePosition: pr.mergeQueueEntry?.position ?? null,
    checksState: rollup?.state || null,
    checksIncomplete: Boolean(rollup?.contexts.pageInfo.hasNextPage),
    checks: (rollup?.contexts.nodes || []).map((check) => ({
      name: check.name || check.context,
      status: check.status || 'COMPLETED',
      conclusion: check.conclusion || check.state,
      url: check.detailsUrl || check.targetUrl,
    })),
  };
}

export async function generate(token, output) {
  if (!token) throw new Error('GITHUB_TOKEN is required');
  let cursor = null;
  const prs = [];
  do {
    const response = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'winccoa-tools-pack-site' },
      body: JSON.stringify({ query, variables: { query: 'org:winccoa-tools-pack is:pr is:open is:public', cursor } }),
    });
    if (!response.ok) throw new Error(`GitHub GraphQL HTTP ${response.status}: ${await response.text()}`);
    const result = await response.json();
    if (result.errors?.length) throw new Error(`GitHub GraphQL: ${result.errors.map((error) => error.message).join('; ')}`);
    const search = result.data.search;
    if (search.issueCount > 1000) throw new Error('GitHub search exceeds its 1,000-result limit; partition the query before generating the snapshot');
    prs.push(...search.nodes.map(normalizePr));
    cursor = search.pageInfo.hasNextPage ? search.pageInfo.endCursor : null;
    if (search.pageInfo.hasNextPage && !cursor) throw new Error('GitHub returned a missing pagination cursor');
  } while (cursor);
  await writeFile(output, JSON.stringify({ generatedAt: new Date().toISOString(), prs }));
  console.log(`Wrote ${output}: ${prs.length} public open PRs`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await generate(process.env.GITHUB_TOKEN, process.argv[2] || 'static/pr-status.json');
}
