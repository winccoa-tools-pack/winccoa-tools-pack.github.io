---
title: "WinCC OA linter - OAlint"
description: "Vision idea tracked as GitHub issue #34."
---

- Status: **open**
- GitHub issue: [winccoa-tools-pack/.github#34](https://github.com/winccoa-tools-pack/.github/issues/34)
- Last sync: 2027-01-02 08:59:21 UTC
- Labels:
- enhancement
- CI
- DevOps
- containers
- oa-lint
- QG
- vs-code-extension
- npm-library
- gh-oa-actions
- oa-test
- AI-topic
- core
- api
- quality
- needs-triage
- status/planning
- area/build

---

# OALint implementation umbrella

OALint is the unified WinCC OA static-analysis and quality platform for local CLI use, VS Code, GitHub Actions, Jenkins, Azure DevOps and WinCC OA Docker images.

This umbrella issue is not a generic checklist-review framework. It is a WinCC OA-specific platform with a stable public contract and optional private/ETM adapters.

## Architecture decisions

- Brand and CLI name: `OALint` / `oalint`
- Public organization: `winccoa-tools-pack`
- Initial implementation: one public monorepo
- Package naming follows existing organization conventions:
  - npm packages: `npm-winccoa-*` repositories and `@winccoa-tools-pack/*` npm packages
  - VS Code: `vscode-winccoa-*` repositories
  - GitHub Actions: `github-action-winccoa-*` for a single action
- Public checks run through the same CLI contract as private/ETM checks.
- The monorepo must keep module boundaries suitable for later extraction into separate repositories.
- Customer and ETM-specific checks can be added as private or forked adapters.
- SARIF 2.1.0 is the initial findings format.
- JSON, HTML and JUnit are exports and summaries, not competing source findings formats.
- Public JSON schemas are versioned and authoritative.
- Check and runner manifests are mandatory.
- Groovy is orchestration only; checks are implemented in npm, Python, native executables or CTRL adapters.
- Native and Docker execution must use the same check entry points and produce equivalent results.

## Public/private split

Public Community repositories and packages contain reusable runners, schemas, public checks, docs and templates.

Private ETM/Azure repositories may contain:

- QC-ID/TFS policy
- internal rule configuration
- credentials
- Azure/Jenkins PR publishing
- private Docker assumptions
- customer- or organization-specific policies

## Subissues

- #143 RFC and repository boundaries
- #144 Core CLI
- #145 Runner contract
- #146 SARIF and JSON schemas
- #147 Public monorepo structure
- #148 CtrlPPCheck adapter
- #149 Public config and Markdown adapters
- #150 VS Code integration
- #151 GitHub/Jenkins/Azure integrations
- #152 Docker and native Windows/Linux support
- #153 Testing, templates and regression gates

## Implementation sequence

1. Resolve the RFC and contracts before feature implementation.
2. Implement core CLI, manifest discovery and dependency doctor.
3. Implement the runner contract and normalized result model.
4. Publish JSON schemas and golden SARIF/JSON reports.
5. Create the monorepo module layout and check-template generator.
6. Implement the CtrlPPCheck and public config/Markdown adapters.
7. Add VS Code and CI publishers.
8. Add Docker and WinCC OA full-image smoke tests.
9. Complete Windows/Linux reproducibility and documentation.

## Test requirements

Every implementation subissue must include tests. Minimum coverage:

- Unit tests
- Contract tests
- Schema validation tests
- Golden SARIF and JSON reports
- Missing/incompatible dependency tests
- Windows and Linux command tests
- Docker smoke tests
- Success, finding, invalid configuration, missing tool and execution-failure cases
- Regressions for every fixed bug
- Semantic comparison of native versus Docker findings

## Documentation requirements

Every public CLI, check and runner must document:

- Windows PowerShell command
- Linux Bash command
- Docker invocation where applicable
- Required dependencies and versions
- Dependency-check behavior
- JSON/SARIF output
- Configuration and examples
- GitHub, Jenkins and Azure pipeline examples
- Extension boundary for custom/private checks

## Definition of done

- Public repository layout and package names are documented.
- Core CLI and runner contracts are versioned.
- Public schemas are published and tested.
- One real public check works through npm, native Windows/Linux and Docker entry points.
- SARIF findings are usable in VS Code, GitHub and PR publishers.
- A private adapter can use the public contract without code duplication.
- Tests prevent findings, schema and runner regressions.
- All open #oa-lint issues are linked to or migrated into a subissue.

## Existing issue mapping

- #34 is this umbrella issue.
- Existing #7 project analyzer work should be split or linked to RFC, runner and checks.
- Existing #23 covers VS Code static-analysis UX and maps to subissue #150.
- Existing #24 covers OCI image build/publish and maps to subissue #152.
- Existing #4 covers config editing and maps to public/private config validation work.

## Agent handoff

Start with #143. Implement subissues in dependency order. Do not edit product repositories or proprietary Jenkins/Azure code unless explicitly scoped by the subissue. For any implementation, include tests and documentation in the same change.
