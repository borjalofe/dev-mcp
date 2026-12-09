# Issue 13 — collection-query emitter

Feature: the third emitted pattern. A generated project gains `GET /products` answering a paginated
collection, with the query grammar fixed here because the pack document fixed none.

Issue: #13 · Branch: `issue/13-collection-query` · Base: `ae73307`

## Specs

- **S1** — Issue #13 scope, verbatim: "Emit the `collection-query` pattern: controller, query DTO with Zod
  validation, use case over the repository port, in-memory adapter, error mapping, OpenAPI decorators, e2e
  test. Pagination starts at page 1 with size 25 and a maximum of 100, with the filter, search and sort
  grammar the pack document fixes."
- **S2** — Issue #13 acceptance, verbatim: "The `stories` of the example document for this pattern hold,
  including a page and size outside their bounds being refused. A missing `X-API-Version` header returns 400
  and leaves stored data unchanged."
- **S3** — The grammar, decided by the human on 2026-12-08, verbatim: "page, pageSize, q, sort y filtros por
  campo", described as: "`page`, `pageSize`, `q`, `sort=<campo>:asc|desc` y `filter.<campo>=<valor>` por campo
  declarado"; "`q` busca substring case-insensitive en los campos `string` del recurso"; "`filter.<campo>`
  compara por igualdad con coerción según el tipo del campo; un valor inválido es `VALIDATION_FAILED` 400";
  "Todo el filtrado y el orden viven en el adapter in-memory".
- **S4** — Pagination keeps the generated project's own convention, unchanged: page 1 is the first page,
  the default size is 25, the maximum is 100, and an out-of-range page or size is refused, never clamped
  (`PAGE_DEFAULT`, `PAGE_SIZE_DEFAULT`, `PAGE_SIZE_MAX`, `resolvePagination`).
- **S5** — `q` matches a case-insensitive substring over the resource's text fields, which are the fields of
  type `string` and `email`. It searches no other type.
- **S6** — `sort` accepts only `<field>:<asc|desc>` for a declared resource field and one of the two
  directions; anything else is refused with 400 `VALIDATION_FAILED` before any record is read.
- **S7** — `filter.<field>` is accepted for every declared resource field, compared for equality after the
  field's type coerces the text value; a value the type cannot coerce is refused with 400
  `VALIDATION_FAILED`. An absent filter matches everything.
- **S8** — The response is the generated project's container: `{ items, pagination }` with
  `{ page, pageSize, total, totalPages }`.
- **S9** — A missing `X-API-Version` header answers 400 `UNSUPPORTED_API_VERSION` and leaves the stored
  records unchanged; the guard is global, so the emitter adds nothing for it.
- **S10** — A collection document declares no path binding and no 404 error, because a collection route has
  no identifier and no single missing resource. A collection document that declares either is refused by
  name, and a document that declares a 404 for a collection is not silently accepted.
- **S11** — The collection query surface is a property of the pattern, not of the document: the emitter
  synthesizes `page`, `pageSize`, `q`, `sort` and one `filter.<field>` per declared field, and derives the
  searchable fields and the sort enum from `resource.fields`. Two documents differing only in their declared
  inputs cannot produce two different surfaces.
- **S12** — The port and the in-memory adapter gain one method, `page(query: PageQuery)`, which owns search,
  filter, order and slicing. Both shared files render identically for every pattern, so a second endpoint on
  the same resource still finds them unchanged.
- **S13** — The example document `docs/proposals/examples/v1/list-products.endpoint.json` carries the
  `stories` S2 measures, and `docs/proposals/v1-endpoint-pack.md` states the grammar this slice enforces,
  because S1 names the pack as the source and it fixed none.
- **S14** — README, the pack's pattern status line and ADR `0004` state that three of four patterns have an
  emitter, in the same pull request that makes it true.

## Tasks

| ID | Task | Specs | Commit |
| --- | --- | --- | --- |
| T1 | Grammar and example: pack section, `list-products.endpoint.json` | S3, S5–S8, S10, S13 | `docs(proposal): fix the v1 collection query grammar` |
| T2 | View: pattern opened, output/path/error gates, query surface, container type | S3, S10–S12 | `feat(endpoint): emit the collection-query pattern` |
| T3 | Templates: query DTO branch, controller `@Query`, port/adapter `page`, use case, e2e | S4–S9, S12 | same as T2 |
| T4 | Unit tests: acceptance for the pattern and the refusals it keeps | S1, S10, S11 | same as T2 |
| T5 | CI: the generated-project job emits the collection route | S2, S8 | `ci: generate a collection route in the generated-project job` |
| T6 | Docs: README, pack status, ADR | S14 | `docs(endpoint): record the collection-query slice` |

## Log

L1. Human request, verbatim: "#28 mergeada, continua con #13"

L2. Human decision on the open grammar, verbatim: "page, pageSize, q, sort y filtros por campo". The issue
said the grammar was "the filter, search and sort grammar the pack document fixes"; the pack fixes no such
grammar — `page`/`pageSize`/`page` appear nowhere in it, and no `sort`, `filter` or `search` term appears in
the schema — so the decision was taken by the human rather than read from the document. The chosen option
carried its own caveat: "superficie pública nueva y bastante lógica de adapter; probablemente empuja el slice
por encima de las ~400 líneas y conviene partirlo en dos PRs". The slice is delivered as one pull request
because the issue is one trace and the parts describe one behaviour; the authored-line count is recorded here
at delivery time and the reviewer decides whether it should have been two.

L3. The query surface is synthesized from the pattern and the declared fields (S11) instead of being declared
as request bindings. A binding-per-query-parameter would let two documents produce two grammars for the same
pattern, and the issue fixes the grammar once. It also keeps `filter` and `sort` impossible to declare
inconsistently with `resource.fields`.

L4. The errors file changed owner, discovered by running the slice instead of by reading it. The emitter
wrote `src/products/product.errors.ts` from the first document that touched the resource, so the collection
document - which answers no 404 and therefore names a smaller set - was refused with `file-conflict` against
its own siblings. The template's own docstring already said "the failures this document names", so the path
was the defect. Naming the file after the use case rather than after the operation is what keeps both
invariants: a resource-wide name collides between documents with different error sets, and an
operation-wide name makes two routes that bind one use case rewrite each other's file. `set-product-active`
gained `set-product-active.errors.ts` and the read route's file became `get-product.errors.ts`; a project
generated by issue 11 keeps an unreferenced `<resource>.errors.ts` that is safe to delete.

L5. The DTO's filter mapping was wrong and the emit test did not catch it: `{{#each filterFields}}` over a
list of strings printed `{{name}}` as empty, so the returned object had five empty keys and the generated
project failed `tsc` with `TS1136`. The test asserted the schema side (`"filter.active": ...`), which was
correct, and never the mapping. Fixed with `{{this}}` and pinned with
`expect(dto).toContain('active: parsed.data["filter.active"],')`.

L6. The differential check against the base found one unrequested change: `set-product-active.controller.ts` gained a
blank line where `main` had none. The cause was the controller template closing two `{{#if}}` blocks on one line:
a line holding two block tags is not standalone, so its newline survives and the body branch began with two. The
tail is now three standalone tags, `{{#if hasQueryGrammar}}` then `{{#unless hasQueryGrammar}}` wrapping the body
branch, so every emitted controller closes its method with the same one-line gap. `npm test` pins it for both the
read route and the collection route.

## Delivery

| Commit | Holds |
| --- | --- |
| `fcce40d` | T1: the grammar in the pack and the example document |
| `bb4f56a` | T2, T3, T4: the view, the templates, the tests, and the four defects running them found |
| `c9ade0f` | T5: the generated-project job emits the collection route |
| `8268001` | T6: README and ADR core.004 |

Slice boundary: 1068 authored changed lines against the ~400-line guidance, so the boundary
is recorded here and the delivery shape is decided at publication. The slice stays one pull
request (L2): the commits above stay green one by one, and the parts describe one behaviour -
a pattern whose surface is derived, with the tests that pin it and the documents that
announce it. The reviewer decides whether it should have been two, which is what L2 asked
for instead of guessing.

Evidence at delivery:

- dev-mcp: `tsc` clean, 11 suites / 134 tests, docs-guard exit 0.
- generated project (`/tmp/ev13-gen.sh`, one init and four documents): `tsc --noEmit` clean,
  7 suites / 31 tests, build clean, `GENERATED_PROJECT_OK`.
- RED, observed by mutating the emitted use case so the bounds stopped being refused: the two
  bounds tests failed with 200 where the story says 400 (2 failed / 7 passed, exit 1), and
  passed again once the file was restored.
- Differential check against `ae73307`: a project built from the base with `get-product` and
  `set-product-active` differs from the same project built from this branch in six files, and
  every hunk is intended - the errors imports and the split errors files, `PageQuery`,
  `PageResult` and `page` on the port, and the adapter's `page` with its search, filter and
  compare helpers. No controller differs, which is how the blank-line defect in L6 was found.

L7. The native review did not conclude. `review-7633cb455f3290f2` froze the candidate at
`d8b0a992` with tier `high` and a 200-line correction budget, then the resilience reviewer
exhausted its whole output budget on reasoning (`nan/mimo-v2.6-flash`, `stopReason: length`,
21,966 of 21,966 output tokens, 60s of a 99s ceiling, zero text blocks) and returned no
verdict. No issue is inferred from a generation failure, and `prepared_reviewers: 0` means the
other three lenses were never admitted either; STATUS reoffered all four slots and reported
`automatic_retry: false`. The human chose to abandon rather than spend another run, so the
lineage was reclaimed as `operator_disposition` by `borjalofe` at `2026-12-09T09:44:50Z` with
`discarded_work: {captured_lens_results: [], findings_present: false}` and quarantined as
`review-7633cb455f3290f2-3534431835`. The candidate stays reviewed by nothing but its own
verified evidence (L6, the Delivery block): it is not approved, and the record says so on both
the pull request and the issue. This is the third lineage in this repository abandoned for the
same reason (after #11 and #24), so it is a harness limit, not a defect in this slice.
