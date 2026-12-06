# Issue 6 - package skeleton, pinned dependency matrix and the CI gate

Tracker: `borjalofe/dev-mcp` issue #6, milestone M1 Generator core, parent concern E1.
Branch: `issue/6-package-skeleton`. One pull request that closes the issue.

## Specs

S1. Scope, quoted from the issue body: "`package.json` for `@borjalofe/dev-mcp` version `0.1.0`, license MIT, Node 22, TypeScript strict, jest with one unit and one e2e project, and a `bin` entry named `dev-mcp`. Every dependency pinned to the exact version of the v1 pack document, with no ranges."

S2. Exclusions, quoted: "Any generator logic, any template, any CI workflow." The CI part is superseded by S6; generator logic and templates stay out of scope.

S3. Acceptance, quoted: "`npm ci` resolves from a clean checkout; `tsc --noEmit` passes on the empty tree; `npm test` exits 0 with zero suites because the no-tests behaviour is explicit rather than accidental."

S4. Evidence, quoted: "The output of the three commands plus the resolved version list."

S5. Pin authority, quoted: "The version matrix lives in `docs/proposals/v1-endpoint-pack.md`. If a pin changes, that document changes first."

S6. CI, quoted from the 2026-12-06 scope-change comment on the issue: "CI moves into this issue. The workflow runs `tsc --noEmit` and the test suite on Node 22 for every pull request, plus a `docs-guard` job that fails when `src/` changes without a change under `docs/` or in `README.md`. Both are wired as required status checks on `main` in this same pull request."

S7. Trace, quoted: "Parent concern: E1. One branch `issue/<n>-<slug>`, one pull request that closes this issue, one Conventional Commit work unit."

S8. Standing rule from `docs/backlog/v1-endpoint-pack.md`: documentation is updated by the pull request that changes behavior, and a documentation-only work unit does not exist. S5 is this work unit's documentation duty.

## Resolutions

- S3 says "zero suites". Jest exits 1 when a project matches no test, so the no-tests behavior is made explicit with `--passWithNoTests` in the `test` script. The unit project also carries one real test (the `docs-guard` rule) because a gate that cannot fail is not a gate; the e2e project stays empty until the first e2e case exists in issue 4.
- S1 says "the exact version of the v1 pack document". The document pins TypeScript, Plop, Handlebars, Zod and the MCP SDK but not the test toolchain, so the toolchain pins are resolved here and written back into the document (S5). Prisma, PostgreSQL, NestJS and Docker pins in `mvp-generation-contract.md` remain v2-only and are not installed by this work unit.
- S6 wires the checks on `main` immediately after the pull request merges, because a required check that names a workflow absent from `main` blocks every merge including this one.

## Tasks

| ID | Task | Specs | Commit |
| --- | --- | --- | --- |
| T1 | Land the corrected backlog document, its manifest and its receipts | S8 | `docs: record the corrected backlog sequencing` |
| T2 | Package skeleton: manifest, pinned matrix, strict tsconfig, license, bin entry | S1, S3, S4, S5 | `feat: add the package skeleton with the pinned matrix` |
| T3 | `docs-guard` rule with its unit test, the CI workflow, required checks on `main` | S6, S4 | `ci: gate pull requests on the type check and the documentation` |

## Log

L1. Human: "resuelve #6"

L2. Context before this work unit: the backlog was published on an approved digest, then corrected after the human rejected CI scheduled in the last issue and documentation as a late issue. Issue #16 was closed as dissolved, the CI scope was moved into #6 by comment, and #17 was narrowed to release only.

L3. Risk named before implementation: item 5 (delivery and environment - this work unit creates the CI pipeline, the dependency matrix and the merge gate). It obliges an independent verifier and a native review after the checks pass.

L4. Slice boundary, recorded because the work unit passes the ~400 authored line
slice: 3 commits, 911 authored lines with the lockfile excluded, of which 600 are
the corrected planning document, its manifest and its receipts. Delivery shape is
one pull request, not two, because the issue requires one pull request that closes
it (S7) and because splitting would land the skeleton on `main` without the gate
that is supposed to protect it.

L5. Checks observed before the pull request: `npm ci` from a clean copy of the
tracked and intended-untracked tree resolved 467 packages in 3s; `tsc --noEmit`
clean; `tsc -p tsconfig.build.json` clean; `npm test` 8 of 8 passing in the unit
project and the e2e project empty by design. The guard was exercised in both
directions from the build output: source-only changes exit 1, source plus
documentation exits 0, the exemption phrase exits 0, and a malformed invocation
exits 2.
