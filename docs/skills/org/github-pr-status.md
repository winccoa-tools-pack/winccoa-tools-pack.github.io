---
title: "GitHub PR Status"
sidebar_label: "GitHub PR Status"
description: "Inspect open pull requests across the organization and identify failures, conflicts, missing approvals, and Dependabot backlog"
---

# GitHub PR Status

Use this skill for org-wide pull-request triage. It is read-only and must not merge or close PRs unless the user explicitly asks.

## Available CLI Helpers

From the `winccoa-tools-pack/.github` repository:

```powershell
.github/scripts/pr-status.ps1
.github/scripts/pr-status.ps1 -Failed
.github/scripts/pr-status.ps1 -Failed -Repo vscode-winccoa-scriptactions
.github/scripts/pr-status.ps1 -Blocked
.github/scripts/pr-status.ps1 -Dependabot
.github/scripts/pr-status.ps1 -Failed -Json

.github/scripts/approve-dependabot-prs.ps1 -DryRun
.github/scripts/approve-dependabot-prs.ps1 -Approve
.github/scripts/approve-dependabot-prs.ps1 -Approve -Repo vscode-winccoa-scriptactions
```

## Triage Rules

1. Start with `-Failed` to show open PRs with failed checks.
2. Use `-Blocked` for dirty, behind, or changes-requested PRs.
3. Use `-Dependabot` for dependency-update PRs.
4. Default to a read-only result. Do not merge, close, or approve in the first pass.
5. Approval of Dependabot PRs is allowed only through the approval helper with `-Approve`, after the user explicitly requests bulk or scoped approval.
6. Separate maintainer-owned feature PRs from Dependabot PRs. Do not approve or merge external human work without review.
7. Before reporting a PR as flaky or failing, verify whether the failure is also present on `develop` or on other PRs.

## Failed Check Handling

For a failed PR:

- Read the check name and conclusion.
- Re-run only when the failure is transient and the branch is otherwise ready.
- Do not admin-merge a PR with failing required checks.
- Open or update a tracking issue when the failure is independent of the PR, such as an existing product bug or dependency incompatibility.
- Report the exact repository, PR number, failing check, and a short cause.

## Output

Keep the report compact:

- Repository and PR number
- Title
- Author
- Merge state
- Review state
- Failed check names
- URL

Use `-Json` for machine-readable follow-up or handoff to another automation script.
