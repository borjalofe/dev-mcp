# Issue 7 - contract loader, validator and semantic checks

Feature document for issue 7. The issue body is the specification; this file records
how it is being built. Task size: large (new subsystem, three source modules, three
test files, one ADR).

## Specs

S1. Load `docs/proposals/v1-endpoint.schema.json`, validate a document against it,
then run the semantic checks: path parameters bound to use case input, declared
responses agreeing with the status codes used, pattern compatible with method,
identifier declared as a field, error responses carrying a code, unique criterion
ids. One actionable message per violation, naming its location.

S2. Emission and any file write are out of scope.

S3. The shipped example passes. Each of the 15 structural and 8 semantic mutations
in the validation script is a unit test that the loader rejects with its expected
message.

S4. A table maps each test name to the violation it proves.

S5. Parent concern E1. One branch, one pull request, one Conventional Commit work
unit.

## Resolutions

- R1. The gate is a general JSON Schema validator, not a hand-written engine: the
  contract file is the single source of truth, so the validator must be driven by
  it. `ajv@8.20.0` implements draft 2020-12, which the schema declares. Recorded in
  ADR-0001 together with the contract-as-input decision this issue exists for.
- R2. The schema ships with the package. The canonical copy lives at
  `src/contract/v1-endpoint.schema.json`; `docs/proposals/v1-endpoint.schema.json`
  stays the published format. A test asserts the two are byte-identical, so the
  copy cannot drift silently.
- R3. A violation carries a JSON Pointer and a message; formatting is
  `<pointer>: <message>` so a caller can locate it without parsing prose. An empty
  root pointer renders as `$`.
- R4. Semantic messages cover the same violations as the validation script, because that script is what the issue cites as the reference, and each one names a single location. The wording is the tool's own where the script's phrasing was unclear or where it dumped a Python list, and `docs/proposals/v1-validation-report.md` fixes what "expected message" means for each test.
- R5. `loadEndpointDocument` takes text, not a path: reading a file, choosing an
  exit code and printing are the caller's business, which keeps S2 true and makes
  the loader testable in-process.
- R7. The semantic gate is not part of the public surface. It assumes a document
  that already passed the structural gate, so a direct call with anything else is a
  programming error rather than an input to validate. The loader stays the only
  supported entry, which is also why a document that never parsed can never reach
  it.
- R6. No CLI command is added. Section 3 of the proposal fixes the command set to
  `init` and `add endpoint`; a `validate` subcommand would be an unrequested
  surface. The loader is exercised by tests and consumed by issue 8 onward.

## Tasks

| ID | What | Spec | Route | Commit |
| --- | --- | --- | --- | --- |
| T1 | Violation shape and its formatting | S1, R3 | inline | 1 |
| T2 | Schema module: canonical copy, drift test, ajv setup | S1, R1, R2 | inline | 1 |
| T3 | Structural gate with the 15 mutations as tests | S3 | inline | 1 |
| T4 | Semantic checks with the 8 mutations as tests | S1, S3, R4 | inline | 1 |
| T5 | Public loader, exports, ADR-0001, test-to-violation table | S1, S4, R6 | inline | 1 |
| T6 | Full verification: typecheck, build, tests, packed tarball | S3 | inline | 1 |

## Log

L1 (verbatim, the human's request):

> #19 mergeada, continua con #7

L2. Previous work unit closed: PR 19 merged as `17efcf9` at 18:25Z, issue 6 closed
again with the four verifier defects fixed on `main`.

L3. Issue 7 read. Scope is loader and validator only; the acceptance names the
existing validation script as the mutation source, so the script's behaviour is the
specification to match, not to improve.

L4. Integration probe before writing the modules, because the stack is ESM with
`module: NodeNext` and both unknowns would have been discovered late:

- `import { Ajv2020 } from "ajv/dist/2020.js"` typechecks and runs. The default
  import does not: `ajv` ships CommonJS without an exports map, so the namespace is
  not constructable. Recorded because the obvious form is the broken one.
- The schema reaches `dist/` through the build itself. A JSON import with a
  `type: "json"` attribute is emitted next to its module, so the package needs no
  copy step and the `files` whitelist ships it. Verified by building and listing
  `dist/contract/`.

L5. RED then GREEN. Before the modules existed the three new suites failed to
resolve and the previous unit's 25 tests still passed (RED: 3 failed suites). After
the implementation, `npm test` reports 62 passing across 4 suites, and
`npm run typecheck` exits 0.

Because the whole set passed on the first run, the assertions were proved live
before trusting them: a throwaway negative-control suite asserted a wrong pointer
and a wrong message for two real mutations and failed both as designed, then was
deleted. The Python oracle (`validate_v1.py`) still reports ALL CHECKS PASSED
(26 checks) against the untouched proposal artifacts.

L6. Slice boundary. The issue asks for one Conventional Commit work unit, so the
commit is one, but it is past the ~400 authored line guideline: 1364 authored lines
in 1 commit against `origin/main`, lock files excluded. The shape is not uniform:

- 433 lines are the byte-identical copy of the published schema that R2 requires,
  and 126 are the document types. Neither is new behaviour.
- The rest is 356 lines of source, 199 of tests and 249 of documentation, the last
  counting the task file this note is in.

Delivery shape: one pull request, as the issue states. A reader who wants the
behaviour can read `src/contract/semantics.ts` and the two test files; the schema
copy is verified by identity, not by reading.

L7. Independent verification, and what it changed. The verifier returned S1-S5
covered and reported three findings; every one is fixed or recorded here:

- The validation report undercounted itself: it said 23 mutations while its own
  tables list 28, and it described the semantic rows as reproduced one for one from
  the script when five of them are cases the script checks without mutating. Both
  numbers corrected, and the loader table gained the row for the test that feeds
  values no JSON document can hold.
- `validateSemantics` was exported from the public entry and threw when called with
  an empty object. Hardening it would mean defending against a type violation; the
  export was the mistake, so it is gone (R7) and only the loader remains reachable.
- The report said `formatViolation` renders `$(...)` when it renders `$: message`.
  Corrected.

Two regression tests were added with the fixes: the loader never throws on a symbol,
a bigint, a function or `undefined`, and a criterion id duplicated across two
different stories is rejected. The suite is now 64 tests.

The verifier also probed agreements this unit deliberately does not enforce, and
both are now written into the report's bounds: a repeated path parameter is accepted
because the binding check compares sets exactly as the script does, and
`resource.pluralName` is not required to derive from `resource.name` because the
published format states no derivation rule.

L8. The native review of this candidate did not run, by decision of the human, who
chose to proceed without it after the relay failed twice on the previous candidate
with exhausted reviewer reasoning and no verdict. The assessment is on record and
says the review is due: high risk, 17 paths, 1432 changed lines, escalated as item 5
for the new runtime dependency. The review is therefore unavailable, not passed, and
the same line stays in the closing report. A third attempt would have repeated a
known-failing configuration, not tested a new hypothesis.

L9. Closing state. The pull request is 20, three commits, both required checks green
on the head. The human decided to proceed without the native review (L8), so the
merge is theirs and this work unit ends at "ready to merge", not at "merged".
