# Issue 12 — `resource-create` emitter

Emit the fourth and last v1 pattern: `POST /<pluralName>` creates one resource, assigns the fields the document marks generated, refuses a value a unique field already holds, and answers 201 with the stored resource.
Specification: issue #12 (`[UPDATE] 7. resource-create emitter`) plus the decisions recorded in L2.

## Specs

- **S1.** Issue #12 scope, verbatim: "Emit the `resource-create` pattern with the same slice as issue 5: controller, Zod DTO, use case over the repository port, in-memory adapter, error mapping, OpenAPI decorators, e2e test."
- **S2.** Issue #12 exclusion, verbatim: "The other three patterns, and any identifier generation strategy beyond the one the document declares."
- **S3.** Issue #12 acceptance, verbatim: "The `stories` of the example document for this pattern hold, including the validation and conflict outcomes. A missing `X-API-Version` header returns 400 and leaves stored data unchanged."
- **S4.** Issue #12 evidence, verbatim: "The e2e output plus the generated file list."
- **S5.** `docs/proposals/mvp-generation-contract.md:149` (the v2 reference this v1 narrows), verbatim: "| Create | `POST /products/` | 201; 400 invalid input; 409 unique conflict. |". The v1 path carries no trailing slash, like every other v1 example: `path: "/products"`.
- **S6.** v1 already fixes the status: `src/contract/semantics.ts:181-188` refuses a `resource-create` document unless `responses` carries a `201` whose body is the resource and the use case output is one resource. The controller therefore returns 201 without a `@HttpCode` decorator, because 201 is Nest's default for `POST`; the e2e asserts the status so the default is pinned rather than assumed.
- **S7.** The create route takes no path parameter and answers no 404: `pathTemplate` is the collection path, and a declared 404 is refused as `unexpected-not-found-error`, mirroring the collection rule at `src/endpoint/view.ts:433`.
- **S8.** The request body is the writable projection of `resource.fields`: every field that is neither `generated` nor `readonly`. Each such field that `required` is true must arrive through a body binding; a required writable field with no binding is refused as `incomplete-create-body`, because the generated record would have a hole the type system cannot see.
- **S9.** Fields the document marks `generated` are assigned by the use case, never read from the body: `uuid` and `string` take `randomUUID()`, `date` takes `new Date().toISOString()`. Any other type has no value this build can produce, and refuses as `unsupported-generated-field` naming the field. A field that is `readonly` but not `generated` has neither a source nor an assignment and refuses as `incomplete-create-body`.
- **S10.** `unique` is a storage rule the route must answer: exactly one field may be `unique` and exactly one `409` must be declared. Zero declared `409` with a `unique` field is `missing-conflict-error`; two `unique` fields or two declared `409` are `ambiguous-conflict-error`; a declared `409` on a resource with no `unique` field is `unexpected-conflict-error`, which the route could never answer.
- **S11.** The conflict check reuses the port: `page({ page: 1, pageSize: 1, q: undefined, sort: undefined, filter: { <uniqueField>: input.<uniqueField> } })` and a `total` above zero throws the declared conflict class with the offending value in `details`. No port or adapter method is added, so the shared files stay byte-identical for the three shipped patterns.
- **S12.** The `409` code is patched into `STATUS_BY_CODE` by the existing marker edit when the project map does not already know it: a document that names a code (`PRODUCT_SKU_TAKEN`) gets one entry, and a code the map already carries (`CONFLICT`) gets none.
- **S13.** The controller shape follows the binding, not the pattern: `@Param()` and `@ApiParam` are emitted only when the route declares a path parameter, so a create route carries `@Body()` alone. A create document that declares a path or query binding is refused (`path-identifier-mismatch`, `unsupported-binding`), and so is a body binding whose target is a generated field.
- **S14.** Evidence is produced by running: dev-mcp unit suites, the generated project's typecheck and tests (four routes), and the differential check against `ffdc414` for endpoints emitted by the earlier three patterns.

## Tasks

| ID | Task | Specs | Commit |
| --- | --- | --- | --- |
| T1 | Example document `create-product.endpoint.json` with four stories and the pack's DECIDED block | S5, S6, S7, S10 | `8ed7dcb` |
| T2 | View: `createsResource`, `hasPathParam`, generated assignments, conflict fields, five create rules | S6–S13 | `8111842` |
| T3 | Templates: `resource-create/{use-case,e2e}`, controller and DTO branches | S6–S13 | `5d3c95e` |
| T4 | Unit tests: acceptance, the five refusals, the emitted controller and use case | S8–S13 | `8111842` |
| T5 | CI: the generated-project job creates one resource | S14 | `0720ed9` |
| T6 | Docs: README, pack, ADR 0004 | S1–S14 | `8824b8d` |

## Log

**L1.** Human request, verbatim: "#29 mergeada, continua con #12".

**L2.** Decisions this slice makes that the pack left open (the pack fixes the pattern subset at `docs/proposals/v1-endpoint-pack.md:110` and the mandatory version header, and nothing else for create):

- Path `POST /products`: the collection path, no trailing slash, consistent with the other three examples.
- Status 201 is already frozen by `semantics.ts`, so the emitter does not decorate the status; the e2e asserts 201 and would fail if Nest's default changed.
- The body carries the writable projection; generated fields are assigned server-side, because a client-assigned `readonly` field is a contradiction the document should not be able to write.
- The identifier generator is `randomUUID()` for `uuid` and `string` identifiers: a `string` identifier receives a UUID-shaped value, which is honest for an in-memory v1 and recorded here as the limit. No generator plugin, no sequence, no composite key.
- The conflict check reuses `page` with a one-record filter instead of adding a port method, so the port keeps three methods and the shared templates stay untouched for earlier projects.
- `password`, `email` and other generated types need no special case: they take the default branch and are refused by name.

**L3.** Refusal codes added by this slice: `ambiguous-conflict-error`, `incomplete-create-body`, `missing-conflict-error`, `unexpected-conflict-error`, `unsupported-generated-field`. `unsupported-pattern` stays, because the contract can name a pattern this build has no emitter for; with four of four emitted no valid document reaches it, so its test fabricates `siren-list` instead of mutating a real document.

**L4.** Verification and delivery evidence are appended at the `T6` delivery record.

**L5.** Slice boundary. The slice is 807 added and 27 removed lines in 12 files
across six commits, past the ~400-line guidance. It stays one pull request: a create route is
one behavior, and splitting the view from its templates from its tests would land a
pull request whose new refusal codes nothing exercises. The boundary is recorded
here, as the guidance asks, and the delivery shape is chosen at publication.

**L6.** Verification, run against the working tree that produced `8111842`:

- `npm test`: 11 suites, 144 tests green. `npx tsc --noEmit` clean.
- Generated project: `init` plus five documents (`get-product`,
  `getProductDetails`, `set-product-active`, `list-products`, `create-product`) in
  `/tmp/ev12/product-api`. `npm run typecheck`, `npm test` and `npm run build` all
  exit 0; 8 suites, 35 tests, up from 31 before this slice. The create route writes
  five files, patches its module and the status map, and leaves `src/app.module.ts`
  unchanged because the module was already registered.
- Differential against `ffdc414`: the four documents of the three earlier patterns
  emit **byte-identical** trees, `diff -r` reporting zero lines. The controller
  template gained a branch this slice, and the branch is invisible to a route
  without a body and without a query grammar.
- RED probe on the conflict check: making the unique check stop answering turns the
  generated e2e red (`Expected: 409`, `Received: 201`, one failed, three passed,
  exit 1); restoring the check returns four of four, exit 0. The probe answers the
  question the unit tests cannot: the generated test fails when the generated
  behavior breaks.
- `docs-guard`: exit 0, source and documentation changed together.

**L7.** The five refusals are exercised by name in `test/unit/endpoint-view.test.ts`,
and the emitted text is pinned in `test/unit/endpoint-emit.test.ts`. The generated
e2e pins the four stories, including 201, which needs no decorator: a change to
Nest's default for `POST` would fail the generated test rather than the emitter.

**L8.** Independent verification, run against `312576a` in a scratch copy, returned
`S1`-`S14` **met** and no blocker. It reproduced the recorded evidence (`npm test`
144 green, `tsc --noEmit` clean, generated project 8 suites and 35 tests, byte
identical differential against `ffdc414`, five refusals leaving the tree unchanged)
and added its own runtime probe: five cases covering 201 with read-back, 400
`VALIDATION_FAILED`, 409 `PRODUCT_SKU_TAKEN` with `details`, 400
`UNSUPPORTED_API_VERSION`, and an unchanged `total` on each failure. It also posted
client-supplied `uid` and `createdAt` and got a fresh UUID and a server timestamp.
Two advisories, neither a correction: the CLI stderr prints the refusal message
without its code token, which is the pre-existing pattern for every refusal and is
why the codes are asserted through the view; and `unsupported-pattern` is
unreachable through the loader because the pattern union is closed, which `L3` and
the README already state. The pipeline file was verified by content only: it was
not executed locally.

**L9.** Native review did not conclude. START froze the candidate as `high` with the
four lenses and 809 changed lines; with the group forecast acknowledged, the
`review-resilience` reviewer exhausted its 21403-token output ceiling on reasoning
and returned no verdict (`reviewer-empty-output`, `stopReason: length`). No lens
result was admitted and no finding was inferred from the failure. The reviewer
model and its output ceiling are human-owned settings, so the review was not
retried: the lineage `review-94227e855864ec7f` was abandoned with
`operator_disposition` at `2026-12-09T19:39:16Z`. The verification above is the only
evidence this slice carries, and the delivery decision is made on it.
