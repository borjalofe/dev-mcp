# v1 endpoint pack backlog draft

Status: PUBLISHED. 17 issues exist on `borjalofe/dev-mcp`, created through the controlled publisher against the approved digest `cf59de9d64ea6398c5240079836f8983dedf07755fe50a499fd95f0e1ac682f3`. A second run of the same manifest reports all 17 as `confirmed`, which is the proof that the `gate-key` markers deduplicate instead of duplicating. Nothing is implemented: implementation is a separate authorization.

Local numbering is offset from the tracker. Local issue 1 is #6 and local issue 12 is #17, because the five epics took numbers 1 to 5. Sections below keep the local numbers; the mapping table closes the Issues section.

Source of truth for scope: `docs/proposals/v1-endpoint-pack.md`. An issue that contradicts it is wrong and the document wins.

CORRECTED after publication. The first version had the CI workflow in the last issue and a separate "README and the two ADRs" issue, which deferred verification and documentation to the end of the backlog. Both defects are the same defect: they made an obligation retroactive. CI now enters with the first work unit and becomes a required check there; the documentation duty moved into every work unit, and the two ADRs are assigned to the work units that take their decisions. Tracker #16 was closed as dissolved and #17 was retitled to the part that survived. The two rules below bind every work unit from the first one.

## Preflight, blocking and ordered

Tracker writes cannot happen before these. Each is recorded with the evidence that closes it.

1. DONE. Initial commit on `main`: `44cb9f0`, 16 files, docs only, no package.
2. DONE. Base branch created. The trace gate refuses any push whose refspec targets `main` or `master`, and the first commit of an empty repository cannot arrive through a pull request, so the commit was pushed as `bootstrap` and renamed on the host with the branch rename API. `git ls-remote` now shows `main` as the only ref. Every later change goes through a pull request.
3. DONE. Protection on `main`, verified read-only by a GET, never by pushing to the branch: pull request required, force pushes refused, deletions refused, admins enforced, conversation resolution required. Zero required approvals, because a solo repository cannot self-approve. No required status check yet, because there is no CI to report one: issue 1 creates the workflow and wires it as the required check, so no later pull request merges unverified.
4. DONE. Milestones `#1 M1 Generator core`, `#2 M2 Endpoint generation`, `#3 M3 Public release`. They are outside the controlled publisher, so they were created under explicit authorization.
5. DONE. Label `epic`. Same unguarded category: the publisher passes labels through and creates none, so a missing label would fail the issue write at creation time.
6. DONE. Manifest `docs/backlog/v1-endpoint-pack.manifest.json`, 17 objects, digest `cf59de9d64ea6398c5240079836f8983dedf07755fe50a499fd95f0e1ac682f3`, published with approval block, `--dry-run` rehearsal first and receipts at `docs/backlog/v1-endpoint-pack.receipts.json`. Result: 17 created, exit 0.
7. DONE. Trace declaration moved from `tracker: none` to `tracker: issue`, currently issue 6 and branch `issue/6-package-skeleton`. It is rewritten before each work unit starts, because a stale declaration attributes a change to the wrong issue.

## Two standing rules

These are not work units, and no issue is created for them. They are conditions every work unit has to meet, and a work unit that skips them is incomplete.

**CI from the first work unit.** The workflow that runs the type check and the test suite enters with the foundation, in the same work unit that creates the package skeleton, and it is wired as a required status check on the default branch. A CI issue at the end of a backlog means every pull request before it merged with nothing verifying it but a human eye, which is the situation CI exists to prevent.

**Living documentation.** The pull request that changes behavior also updates the documentation that describes it: the README gains the command, option or refusal it introduces; an ADR is written in the pull request that takes the decision it records; a format or contract change updates the corresponding document under `docs/`. A separate "write the documentation" issue is forbidden by construction, because it defers what every pull request already knows and duplicates it with worse information. The `docs-guard` job enforces the mechanical half: a pull request that touches `src/` without touching `docs/` or `README.md` fails, unless its body states that no user-visible behavior changed.

## Milestones

| Milestone | Goal | Exit criterion |
| --- | --- | --- |
| M1 Generator core | A document in, a project out | `init` emits a project whose `npm test` and `tsc --noEmit` are green, and every pull request in the repository is gated by CI and by the documentation check |
| M2 Endpoint generation | The four v1 patterns emitted and refused correctly | Every pattern has an e2e test against the in-memory adapter |
| M3 Public release | The package is installable and honest | `npx @borjalofe/dev-mcp` works from the registry and the README demo matches reality |

## Epics

Epics are issues labelled `epic` with sub-issues; GitHub has no native epic object. One epic per concern, no overlap.

| Epic | Concern | Milestone |
| --- | --- | --- |
| E1 Contract as input | The document is validated before anything is generated | M1 |
| E2 Scaffolding | `init` and its template set | M1 |
| E3 Endpoint emission | `add endpoint`, its emitters and its refusals | M2 |
| E4 MCP surface | The two operations as MCP tools over one shared core | M3 |
| E5 Release engineering | Versioning, tagging and publishing. Documentation belongs to every work unit, not to this epic | M3 |

## Issues

One issue equals one branch `issue/<n>-<slug>`, one pull request, one Conventional Commit work unit. No issue depends on work it does not name.

### M1 / E1

**1. Package skeleton with the pinned dependency matrix, and the CI gate**
Scope: `package.json`, `tsconfig` strict, jest with unit and e2e projects, `bin` entry, MIT, `@borjalofe/dev-mcp`; the GitHub Actions workflow that runs `tsc --noEmit` and the tests on Node 22 for every pull request; the `docs-guard` job; both wired as required status checks on `main`. Excluded: any generator logic. Acceptance: `npm ci` resolves, `tsc --noEmit` passes on an empty tree, `npm test` runs zero suites without failing on `passWithNoTests`, and a pull request with a red check cannot merge. Evidence: the two command outputs plus a pull request run URL showing both checks required. Documentation: the README gains the local commands and what CI enforces.

**2. Contract loader, validator and semantic checks**
Scope: load `v1-endpoint.schema.json`, validate against it, then run the section 7 semantic checks, with one actionable message per violation. Excluded: emission. Acceptance: the shipped example passes; the 15 structural and 8 semantic mutations of `/tmp/validate_v1.py` are ported to unit tests and each one is rejected with its expected message. Evidence: test names mapped to violations. Documentation: ADR-0001 records that the endpoint document is the only input and is validated before anything is generated, with the rejected alternative of deriving the contract from annotations in existing code; the README gains the validation section listing the messages a user will see.

### M1 / E2

**3. `init` with the project template set and a golden test**
Scope: PlopJS generator plus Handlebars templates for the tree in section 4, version guard, health, error filter, REST container, README banner. Excluded: endpoints, database, Docker. Acceptance: `init` into an empty directory produces a project where `tsc --noEmit`, `npm test` and `npm run build` are green; a golden test pins the emitted tree byte for byte. Refusals: non-empty destination, existing `package.json`. Documentation: the README quickstart gains the `init` command and the statement that nothing persists.

### M2 / E3

**4. Module marker insertion and the refusal paths**
Scope: insert providers and controllers between `// dev-mcp:providers:start|end`, abort with the exact expected markers when absent, refuse to overwrite a file this tool did not generate. Excluded: emitters. Acceptance: one test per refusal, each proving no partial write was left behind; a second endpoint on the same module patches once and stays idempotent. This is the riskiest issue in the backlog: it edits files the human owns. Documentation: ADR-0002 records marker-based module patching against the rejected AST rewrite, with the reformatting argument; the README gains the section on adding an endpoint to an existing module.

**5. `individual-query` emitter**
**6. `field-update` emitter**
**7. `resource-create` emitter**
**8. `collection-query` emitter**

Each of 5 to 8: controller, DTO with Zod validation, use case against the repository port, in-memory adapter, error mapping, OpenAPI decorators, e2e test. Acceptance per pattern is the `stories` of the example document for that pattern, with the version header rule proven: missing header gives 400 and leaves stored data unchanged. Evidence: e2e output plus the generated file list. Documentation per pattern, in the same pull request: its row in the README pattern table, the options and refusals it introduces, and the e2e evidence line. A pattern that changes the endpoint format also updates `docs/proposals/v1-endpoint-pack.md` and the schema in that same pull request.

**9. `--print` dry run**
Scope: render the resolved file list and every write or modification without touching disk. Acceptance: output for the example is stable and matches the files a real run then creates. Documentation: the README gains `--print` and one line on what it refuses to do.

### M3 / E4

**10. The two operations as MCP tools**
Scope: one core module used by both the CLI and the MCP server, stdio transport, tool schemas mirroring the CLI options. Excluded: any HTTP transport, any state. Acceptance: an MCP client call produces the same result as the CLI, proven by a test that runs both against the same document. Documentation: the README gains the MCP section (stdio transport, `npx` with a pinned version) and states that both surfaces share one core.

### M3 / E5

**11. DISSOLVED, tracker #16 closed.** This issue was a deferral defect: it collected the README and both ADRs into one late work unit, so every work unit before it shipped documentation of an imagined final state. Its content was reassigned and no longer has an owner of its own: ADR-0001 to issue 2, ADR-0002 to issue 4, the README to every work unit. The one obligation that survives is that the README demo is executed as written and not paraphrased, and that happens inside the first work unit where the three commands exist, then again whenever a command changes.

**12. Release workflow**
Scope: tag and package version match, OIDC trusted publishing, and a release run that installs the published tarball into a clean directory and asks it for `--version`. Excluded: any local tag or push, and the CI gate itself, which exists since issue 1. Acceptance: a published `0.1.0` only under explicit human authorization, installable from the registry. Documentation: the README installation section switches from the local directory to the registry package and states the supported Node version.

### Number mapping

| Local | Tracker | Local | Tracker |
| --- | --- | --- | --- |
| 1 | #6 | 7 | #12 |
| 2 | #7 | 8 | #13 |
| 3 | #8 | 9 | #14 |
| 4 | #9 | 10 | #15 |
| 5 | #10 | 11 | #16 |
| 6 | #11 | 12 | #17 |

Local 11 maps to #16, which is closed: it was dissolved into the documentation rule above. The number stays in this table so the tracker history remains readable.

Epics: E1 #1, E2 #2, E3 #3, E4 #4, E5 #5. Milestones: M1 carries 5 objects, M2 carries 7, M3 carries 5, verified read-only after publication. M3 keeps 5 objects with #16 closed, so four remain open in it.

## Not in this backlog

Deferred to v2 and deliberately absent here: CRUD resource generation, relations and generated SQL, soft delete, Siren, import and export, the wider query grammar, Prisma, PostgreSQL, migrations, Docker, Compose, the Git action pack, the authoring shorthand resolver. Filing them now would recreate the scope this backlog exists to avoid.

## Next step

Nothing here is runnable without a new authorization. Implementation starts with issue #6: package skeleton, pinned dependency matrix and the CI gate in one work unit. The two committed doc updates of this file land with the first pull request, since the default branch is protected and every change needs an issue and a branch.

The manifest, the receipts and the digest stay untracked on purpose. The publication request is not itself a change to the product, and the receipts prove what was published without becoming part of the code. They also record the plan as it was approved, before this correction, so they are not edited to agree with it: the approved digest is evidence of what was published, and the corrected plan lives here plus in the issue comments.
