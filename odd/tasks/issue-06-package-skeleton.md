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
| T2 | Package skeleton: manifest, pinned matrix, strict tsconfig, license, bin entry | S1, S3, S4, S5 | `feat: add the package skeleton with the pinned dependency matrix` |
| T3 | `docs-guard` rule with its unit test, the CI workflow, required checks on `main` | S6, S4 | `ci: gate every pull request on the type check and the documentation` |

## Log

L1. Human: "resuelve #6"

L2. Context before this work unit: the backlog was published on an approved digest, then corrected after the human rejected CI scheduled in the last issue and documentation as a late issue. Issue #16 was closed as dissolved, the CI scope was moved into #6 by comment, and #17 was narrowed to release only.

L3. Risk named before implementation: item 5 (delivery and environment - this work unit creates the CI pipeline, the dependency matrix and the merge gate). It obliges an independent verifier and a native review after the checks pass.

L4. Slice boundary, recorded because the work unit passes the ~400 authored line
slice: 4 commits, 926 authored lines with the lockfile excluded, of which 325 are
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

L6. Independent verifier (gentle-ai-verify, Risk item 5) returned S1-S5 and S8
covered, S7 covered with a note, S6 partially covered, and four defects that the
parent accepts:

1. The exemption phrase matched anywhere in the pull request body, so a body that
   merely quotes the rule passed the guard with no documentation change. The rule
   must require the phrase at the start of a line, standing alone as a declaration.
2. The command line entry crashed with an unhandled stack trace and exit 1 when
   `--files` or `--body` named an unreadable path, which collides with the exit
   code that means "the rule failed". An unreadable input is a usage error, exit 2.
3. `README.md` claimed the `engines` field enforces the Node pin. npm only warns
   without `engine-strict`, so the claim was false; the wording is corrected to
   what the field actually does.
4. The task table named commit subjects that do not match the commits, and this
   log stated 3 commits and 600 planning lines for a branch that has 4 commits and
   325 planning lines. Both corrected.

S6's wiring gap is not a defect of the change but of its order: the required status
checks are applied on the host by the parent once the checks are green here, before
the merge, so the merge gate this work unit promises exists when it lands.

T4. Tighten the documentation rule and make the guard fail legibly. Acceptance:
the exemption counts only as a line-start declaration, a leading `./` is not a way
to smuggle a source change, an unreadable input exits 2 with one line on stderr,
and each of those is pinned by a unit test that runs without a prior build.
Commit: `fix: tighten the documentation rule and make the guard fail legibly`.

T5. Correct the wording the verifier found false: the `engines` claim in
`README.md`, and the stale commit subjects and line counts in this document.
Commit: `docs: correct the claims the verifier found overstated`.

L7. T4 and T5 done. The exemption is now a declaration: a line of the pull request
body that, trimmed, starts with `no user-visible behavior`, case-insensitive, with
optional justification on that line. A body that merely quotes the rule no longer
passes. Leading `./` and `/` are stripped from every changed path before it is
classified, so `./src/cli.ts` cannot pose as a path outside `src/`. The entry point
is an exported `run(argv, overrides)` with injected readers and writers, reports an
unreadable `--files` or `--body` path as one stderr line with exit 2, and is
auto-invoked only when the module is the process entry point, so the tests import it
in process and need no build.

Test count went from 8 to 25; one existing test encoded the old, wrong behaviour - a
phrase in the middle of a sentence passing - and was rewritten. `npm run typecheck`,
`npm run build` and `npm test` all exit 0. Probes against the built binary, run by
the parent and not taken from the worker's report: source only 1, source plus docs 0,
`./src/cli.ts` 1, inline mention 1, line-start declaration 0, empty list 0, missing
`--files` 2 with no stack trace, missing `--body` 2, unknown flag 2, no arguments 2.

L5 above still records 8 of 8 because that is what was observed when it was written;
the current count is 25.

L8. The native review owed for Risk item 5 could not produce a verdict. Two group
runs were offered and both ended in the same transport failure: a reviewer model
spent its entire 32768-token output budget on reasoning and emitted no text, first
`nan/qwen3.8-flash` on the readability lens and then `nan/glm5.3-flash` on the risk
lens (`stopReason: length`, 32768 of 32768 reasoning tokens, one text block, zero
text). The failing input was 993 tokens, so the candidate is not the cause: the
ceiling is. Both runs left `mutation_performed: false` and prepared no reviewer, so
no authority was created and no result was invented. The lineage
`review-037720b2f97f2af2` stays in `reviewing` with three pending collect slots.

That is a defect of the review relay configuration, not of this work unit. It is
recorded here as an unavailable check, not as a passed one. The independent verifier
did run, and its four findings are the two commits of this follow-up branch.
