# Website

This website is built using [Docusaurus](https://docusaurus.io/), a modern static website generator.

## Installation

```bash
npm ci
```

## Local Development

```bash
npm run start
```

This command starts a local development server and opens up a browser window. Most changes are reflected live without having to restart the server.

## Build

```bash
npm run build
```

This command generates static content into the `build` directory and can be served using any static contents hosting service.

## Deployment

Deployment is handled by **GitHub Actions** via [`.github/workflows/site.yml`](.github/workflows/site.yml).

- On every push to `main` (and on the daily schedule), the workflow builds the site and deploys it to GitHub Pages.
- Make sure the repository is configured as: **Settings → Pages → Source = GitHub Actions**.

### Pull request activity

The [live activity page](https://winccoa-tools-pack.github.io/activity.html) combines the public GitHub search with a public-PR status snapshot generated during each website deployment (normally daily). The snapshot includes review decisions, checks, merge readiness, auto-merge and merge queue information. Its timestamp and any incomplete check lists are shown on the page. Newly opened or changed PRs can have missing or stale snapshot data.

Open PR labels are shown below each title and can be searched using the pull request filter.

Use **Update** on an individual PR to query GitHub live. Live review information reflects submitted reviews, not GitHub's effective review policy; merge queue information is only available in the snapshot. Anonymous GitHub API rate limits apply. The attention labels are triage suggestions, not guarantees that a PR can be merged.

To generate the snapshot locally, set `GITHUB_TOKEN` to a GitHub token with access to public repositories, then run `node scripts/generate-pr-status.mjs`. It writes `static/pr-status.json`; the deployment generates this file without committing it.

### Branch workflow overview

The activity page also shows the latest workflow runs for the current
`main` and `develop` commits of all public repositories, including archived
ones. It includes event types and non-CI workflows, identifies missing branches
and branches without runs, and links to individual runs. Private repositories are never
included. The timestamp is the snapshot time, not a live status; the snapshot
is regenerated on the daily website deployment or a manual deployment. Runs
still executing during generation remain pending in the snapshot until the next
deployment. This is not a branch-protection verdict.

The snapshot generator is maintained in the central
[`generate-branch-ci.mjs`](https://github.com/winccoa-tools-pack/.github/blob/main/.github/scripts/generate-branch-ci.mjs)
script and must be merged there before deploying the website integration.
