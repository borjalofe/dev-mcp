# Issue 14 - `--print` dry run

Backlog issue `#14` (`issue-09-print`), parent epic E3 Endpoint emission.
Branch `issue/14-print`, one pull request closing `#14`.

## Specs

S1. Scope, quoted from the issue: "`--print` renders the resolved file list and every write or modification without touching disk."

S2. Not in scope, quoted: "Any change to what a real run emits."

S3. Acceptance, quoted: "The output for the shipped example is stable across runs, and it matches the files a real run then creates."

S4. Evidence, quoted: "Both outputs side by side, plus a test proving the disk is unchanged after `--print`."

S5. Trace, quoted: "Parent concern: E3. One branch, one pull request, one Conventional Commit work unit."

## Tasks

| ID | Spec | Route | Commit |
| --- | --- | --- | --- |
| T1 | S1, S2 | Split the emitter into prepare and apply, so the dry run and the real run answer from the same decision | done |
| T2 | S1, S3 | Render the plan, including the lines each patch inserts, and wire `--print` to it | done |
| T3 | S3, S4 | Unit tests: stable output, matches the real run, disk unchanged, every refusal honoured | done |
| T4 | S1, S3 | Documentation: README and the pack line on what `--print` refuses to do | done |

## Log

L1. Human request, verbatim from the selection: `#14 --print dry run`.

L2. Reading the current build: `--print` exists in `src/cli.ts` but answers only half the
question. It builds the view, lists the template plan and stops there, so it never runs
the project checks (a directory that is not a generated project, a module this tool did
not write, a file another endpoint owns, a version the project does not serve), never
sees which status codes the map already holds, and says nothing about the three files
the run patches. A dry run that cannot refuse is a dry run that lies.

L3. Decision: `--print` and a real run share one preparation step. `runAddEndpoint`
becomes `prepareEndpoint` (refuse, render, compare, decide) plus an apply step that
writes and patches. The dry run reports the plan the real run would apply; it renders
`written`, `patched` and `unchanged` with the same words the real run prints, and the
patch lines are the lines the markers would receive. One decision, two consumers.

L4. Decision: the patch detail comes from the marker insertion itself, not from a second
implementation of it. `insertBetweenAllMarkers` gains a variant that also reports which
edits it inserted, so the dry run cannot drift from what the writer does.

L5. Decision: `init` gets no `--print`. Issue 14 belongs to E3, whose concern is
`add endpoint`; `init` refuses a non-empty destination and writes a fixed template set,
so its "plan" has nothing to resolve.

L6. Check: the real run's emitted files must stay byte for byte what they were. The
differential against `cdd682e` covers the shipped example for all four patterns.

L7. Implementation. `src/endpoint/run.ts` is split at the write boundary:
`prepareEndpoint` refuses, renders every planned file into memory, compares each one
with the disk and returns an `EndpointPlan` (`writes` with their bytes, `patches` with
their edits and the subset they still need, `unchanged`); `applyEndpointPlan` writes
and patches, keeping the undo of a failed patch; `runAddEndpoint` is the two in
sequence. `src/endpoint/print.ts` holds `printEndpointPlan` and `formatEndpointPlan`,
and `src/cli.ts` calls it instead of listing the template plan. `checkProject` now
returns the application module it read, so the plan does not read it twice.

L8. Implementation. `insertBetweenAllMarkers` delegates to a new
`applyRegionEdits`, which also returns the edits the text did not already hold. The
plan carries that subset, so a second endpoint on the same resource does not report
the entries the module holds as changes.

L9. Evidence, `--print` against the same project as the run, three calls:
`getProduct: 9 files to write, 2 patches, 0 files unchanged`, the nine `written` paths,
`patched src/common/errors/error-status.ts` with `+ PRODUCT_NOT_FOUND: 404,` and
`patched src/app.module.ts` with its import and its registration; the real run then
wrote those nine files and patched those two; the second `--print` answered
`0 files to write, 0 patches, 10 files unchanged`. A refused `--print` on a directory
`init` did not create exits 1 with the message a real run gives and leaves the
directory with nothing in it.

L10. Check: differential against `cdd682e`, `init` plus the four shipped patterns, both
builds into separate directories. `diff -r` exit 0, zero lines, 45 files each. The real
run emits byte for byte what it emitted before the split.

L11. Check: `npx tsc --noEmit` clean; `npm test` 12 suites, 154 tests (144 before, plus
seven for `--print` and three for `applyRegionEdits`).

L12. Boundary: 591 authored changed lines in one commit on `issue/14-print`, past the
~400-line slice. The slice is not split, because a dry run that refuses nothing is the
bug, and the refactor, the report and the tests that pin them are one behavior: a PR
carrying the report alone would ship a `--print` whose promise no test holds, and a PR
carrying the refactor alone would ship a split with no consumer. Delivery shape: one
branch, one PR, `Closes #14`.

L13. Independent verification (`gentle-ai-verify`, task `mxgjlk5f-5-f0zt`) over
`74a7419`/`8347c53`: S1-S5 met, no BLOCKER, two advisories. It reproduced `--print`
(exit 0, nine writes, two patches with their lines, project hashes identical after),
two runs byte-identical, the dry run's paths against the real run's writes and patches,
the post-run answer (`0 files to write, 0 patches, 10 files unchanged`) with a real
rerun listing the same ten paths, three refusal probes with stderr byte-identical to
the real run and the project unchanged after both, and its own differential against
`cdd682e` (`git archive` + build): `diff -r` exit 0, zero lines, 45 files. Also:
`tsc --noEmit` clean, 12 suites / 154 tests green, and the printed `+` lines equal the
lines the run inserted modulo indentation, including the second-endpoint case where
the held entries are not reported at all.

L14. Advisories and what happened to them. (a) When no status code is pending,
`error-status.ts` is left out of both the report and the run's `unchanged` list; both
consumers agree, so S3 holds, but the report is complete only for the resolved files
plus the probed patch targets. It is not changed here: S2 forbids changing what a real
run emits, and the run's `unchanged` list is the thing to change first. Recorded as a
follow-up, not a fix. (b) The `file-conflict` refusal was covered at runtime but not
pinned by a test, so it gained one: the same document with a field type changed keeps
the paths and changes the bytes, and the dry run and the real run must answer with the
same refusal and leave the project byte-identical.

L15. Native review: due (tier `high`, 872 lines, four lenses, lineage
`review-f6dfefa74e87f2d2`, target `sha256:1dcd90c2...`). START froze the authority
after 132s; the reviewer group returned no verdict - `nan/mimo-v2.6-flash` exhausted
its 20.246-token output budget on reasoning before answering `review-resilience`
(`stopReason: length`, `output: 20246`, `reasoning: 20246`, 603s, zero prepared and
zero submitted reviewers). Fifth lineage in this repository with that failure; the
reviewer model and its ceiling are human-owned configuration. The human chose to
disable the review switch for this clone rather than retry the same settings, so the
lineage stays without a verdict and the independent verification in L13 is the
evidence for this slice. Disposition recorded on issue 14 (comment 7585658029), PR
#32 opened with `Closes #14`, and the delivery shape stays one branch and one PR.
