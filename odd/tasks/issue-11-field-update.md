# Issue 11 — the `field-update` emitter

Feature: `add endpoint` emits one `field-update` endpoint slice into a generated
project, next to the `individual-query` slice that already ships. Milestone M2
Endpoint generation, parent concern E3 Endpoint emission.

## Specs

S1. Scope, verbatim from issue 11: "Emit the `field-update` pattern with the same
slice as issue 5: controller, Zod DTO, use case over the repository port, in-memory
adapter, error mapping, OpenAPI decorators, e2e test."

S2. Not in scope, verbatim from issue 11: "The other three patterns."

S3. Acceptance, verbatim from issue 11: "The `stories` of the example document for
this pattern hold, including the not-found and version-conflict outcomes. A missing
`X-API-Version` header returns 400 and leaves stored data unchanged."

S4. Evidence, verbatim from issue 11: "The e2e output plus the generated file list."

S5. Trace, verbatim from issue 11: "Parent concern: E3. One branch, one pull
request, one Conventional Commit work unit."

S6. The example document is `docs/proposals/examples/v1/set-product-active.endpoint.json`;
its criteria are the specification of behaviour, verbatim:

- `E-ACTIVE-OK`: "A successful update returns 200 with the product representation
  and the new value."
- `E-ACTIVE-NOT-FOUND`: "A missing identifier maps PRODUCT_NOT_FOUND to 404 without
  changing stored data."
- `E-ACTIVE-VERSION`: "The version header is mandatory for this route."

S7. From the same document: `method` is `PATCH`, `request` binds `uid` from `path`
and `active` from `body`, `useCase.output` is one resource, and `responses` declares
200 with the resource, 400 `VALIDATION_FAILED`, 404 `PRODUCT_NOT_FOUND`.

S8. From `src/contract/semantics.ts`, the gate the document must satisfy before the
emitter sees it: `field-update` requires `PATCH`, and requires a 200 response that
carries either the resource or nothing.

S9. From `docs/adr/0003-marker-based-module-patching.md` and
`docs/adr/0004-endpoint-emission.md`: the second pattern reuses the marker regions,
the atomic multi-region patch, the generated-header ownership rule, render with
Handlebars and `noEscape: true`, and the two identities (operation names the HTTP
surface, use case names the domain operation).

S10. From `docs/proposals/v1-endpoint-pack.md` section 3: "`add endpoint` refuses a
destination that is not a v1 project, and refuses to overwrite a file it did not
generate."

## Decisions taken inside this work unit

- **The body validates exactly the declared bindings.** A field declared `required`
  in `useCase.input` must be present in the body; a field declared optional may be
  omitted. No `null`, no partial patch of undeclared fields, no `PATCH` merge
  semantics invented beyond the document. The pattern name describes intent, the
  document describes the contract, and the emitter follows the document.
- **A declared 200 with `body: "none"` returns no body**; the example document
  declares the resource, so the shipped slice returns it. Both shapes come from the
  same template branch, and only the resource shape gets an e2e assertion in the
  example.

## Tasks

| ID | Task | Specs | Route | Commit |
| --- | --- | --- | --- | --- |
| T1 | Branch, trace declaration and this document | S5 | inline | one work unit |
| T2 | Fold the pending one-line proposal correction (`5df4581`) into this branch | S9 | inline | cherry-pick |
| T3 | View: accept `field-update`, keep the two identities, decide return shape and body bindings | S1, S7, S8 | inline | one work unit |
| T4 | Four templates under `templates/endpoint/field-update/`, reusing the five shared ones | S1, S6 | inline | one work unit |
| T5 | Plan: choose the pattern's template directory instead of hard-coding `individual-query` | S1 | inline | one work unit |
| T6 | Emitter and CLI: the file list, the printed report and the refusal messages per pattern | S1, S10 | inline | one work unit |
| T7 | Tests: view, emit and generated-project proof, observed RED before the fix | S1, S3 | inline | one work unit |
| T8 | CI: the generated-project job emits a PATCH endpoint as well as a GET one | S3, S4 | inline | one work unit |
| T9 | Docs: README, proposal pattern section and the e2e output evidence | S1, S4, S9 | inline | one work unit |

## Log

L1. User request, verbatim: "#24 mergeada, continua con #11"

L2. Issue 11 is the specification: scope, not-in-scope, acceptance, evidence and
trace are quoted verbatim in S1-S5. The example document named there already exists
in the repository and was validated with the contract schema, so this work unit adds
an emitter, not a document.

L3. Exploration report (`gentle-ai-explore`, task `mxelk4a1-9-giyp`): `run.ts`
carries no pattern knowledge at all - the only gate is `buildView` - and the
template choice is a literal string in a data row of `planEndpointFiles`, which
receives the view and not the pattern. So a second pattern costs: a view branch, a
`pattern` field on the view, pattern-keyed template paths, and nothing in the
writer.

L4. Decision: `templates/endpoint/` is split by who varies. `shared/` holds the
five files one resource needs once; `dto.ts.hbs` and `controller.ts.hbs` moved to
the template root because one template each reads the pattern from the view; and
`<pattern>/` holds the two files a pattern actually decides, the use case and the
e2e test. The alternative - a full four-file copy per pattern - was rejected: the
`&quot;` escaping defect had to be fixed once, in one place, and a copy would have
hidden it in the other.

L5. Decision: the port gains `save`. The `individual-query` use case only reads, so
the port had `findBy<Identifier>` alone, and a `field-update` needs the write to
cross the same seam or the port stops being a swap point (S8 of issue 10). The
alternative - mutating the object the adapter returned - compiles, passes, and
breaks for every adapter that does not hand out its own storage. Recorded in ADR
`core.004`.

L6. Decision: the DTO parses the whole request, not the body alone. The controller
hands `parseXRequest({ ...params, ...body })` and one schema validates both
carriers: a path value arrives as text and is coerced (`z.uuid()`, the string
carrier), a body value keeps the declared type (`z.boolean()`, not the string enum
the query carrier needs). One parse function, one error path, one shape for the use
case input.

L7. Observed RED, in the honest order. Before this branch, the example document was
refused with `unsupported-pattern`: `test/unit/endpoint-view.test.ts` and
`test/unit/endpoint-emit.test.ts` each asserted exactly that, and both passed. After
the view learned the pattern, those two assertions began to fail against the new
behaviour - the run returned `ok: true` - which is the change the issue asked for.
They were rewritten to a pattern that still refuses (`collection-query`), and the
new assertions for the update slice were added beside them. The tests were written
after the view for the new behaviour; the RED observed for it is the pre-change
`unsupported-pattern` result recorded in the two tests that changed.

L8. Observed RED in the generated project, and its cause. The first full run of the
generated project (`init`, two read routes, one update route) had 2 of 22 tests
failing in `test/set-product-active.e2e-spec.ts`: both tests that assert the stored
record is unchanged after a rejected request. The cause was real and was mine: the
suite's first test updates the record, and the later tests seeded once in
`beforeAll`, so they read the data the earlier test had written. Fix: the template
seeds in `beforeEach`, so every test starts from the documented value. Re-run:
`tsc --noEmit` clean, 6 suites, 22 tests, `npm run build` clean.

L9. Differential check over the shared templates. The change edits templates the
read slice also uses - the port, the adapter, the DTO and the controller - so the
`individual-query` output was generated with the base commit and with this branch
and compared in full. Intended difference: `save` in the port and in the adapter,
and the corrected seed comment that said no route writes. Everything else is
byte-identical, including the controller's single-line `handle(` signature for a
route that carries no body.

L10. Commit slice. The branch holds six commits: `55cf302` folds the pending
one-line proposal correction into this work unit, `01ae4b2` is the emitter,
`2c12b96` is the CI proof, `ed10bf3` is the documents, `409e481` carries the fixes
the independent verifier's advisory findings asked for, and the last one records the
native review outcome. The emitter alone is 425 authored lines and the six commits
together are 688, which is past the ~400-line
slice guidance; the delivery shape chosen here is one pull request, because the CI
job and the documents describe the same behaviour the emitter commit introduces,
and splitting them would ship a commit whose generated-project proof lives
elsewhere. A reviewer reading the emitter commit alone sees the whole behaviour
change; the other three add no code path.

L11. Independent verification (`gentle-ai-verify`, task `mxerqigi-1-ng0z`) over the
candidate `79299d5...HEAD`: S1-S10 met, no blocker, three advisory findings, and it
reproduced the generated-project proof and the read-slice differential on its own.
All three are fixed here:

- The umbrella refusal message had lost the read slice's wording: it said "this
  pattern takes exactly one path parameter" where the base said "individual-query
  takes ...". It now names `${useCase.pattern}`, so the read slice's message is word
  for word what it was.
- The example document's `E-ACTIVE-VERSION` story promised `VALIDATION_FAILED`, but
  the generated version guard answers `UNSUPPORTED_API_VERSION`, which is what the
  e2e asserts. The story was wrong, not the code, and it is corrected.
- ADR `core.004` carried `Work unit: issue 10` while issue 11 added four decision
  paragraphs to it. It now credits both.

The verifier's durable probe on the template is taken: the emit test now pins the
rendered e2e's `const update = ...`, the `{ ...stored, ...update }` assertion and
both `toEqual(stored)` checks, so a template edit cannot silently drop the
"unchanged" claim. Its other probe - a contract-semantics test for the "resource or
nothing" rule - is covered at the view level by "refuses a field-update answering
with a collection".

L12. Native review of this candidate could not conclude. Lineage
`review-625c3761b2a5cd37` (tier high, 789 changed lines, base `79299d5`) ran assess,
inspect, START and the bound group forecast, and then the `review-reliability`
reviewer (`nan/glm5.3-flash`) exhausted its 46,173-token output budget on reasoning
(186,560 characters of thinking, `stopReason: length`) and emitted no verdict. No
lens result was admitted (`prepared_reviewers: 0`, `submitted_reviewers: 0`), so
nothing was evaluated and nothing was rejected. Fresh STATUS reoffered the same
three slots; per the human's explicit decision the lineage was abandoned as
`operator_disposition` by `borjalofe` at `2026-12-08T14:48:56Z`, quarantined to
`.../quarantine/review-625c3761b2a5cd37-1651218903`, with
`discarded_work: {captured_lens_results: [], findings_present: false}`.

The review is recorded as **not concluded**, never as approved. The evidence behind
this pull request is the independent verifier's S1-S10 verdict and the CI jobs;
no reviewer verdict exists for it.
