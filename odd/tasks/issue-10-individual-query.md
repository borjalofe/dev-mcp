# Issue 10 — the `individual-query` emitter

Feature: `add endpoint` emits one `individual-query` endpoint slice into a generated
project. Milestone M2 Endpoint generation, parent concern E3 Endpoint emission.

## Specs

S1. Scope, verbatim from issue 10: "Emit the `individual-query` pattern: controller,
DTO with Zod validation, use case against the repository port, in-memory adapter,
error mapping, OpenAPI decorators and an e2e test."

S2. Not in scope, verbatim from issue 10: "The other three patterns and any
persistence beyond the in-memory adapter."

S3. Acceptance, verbatim from issue 10: "The `stories` of the example document for
this pattern hold. A missing `X-API-Version` header returns 400 and leaves stored
data unchanged."

S4. Evidence, verbatim from issue 10: "The e2e output plus the generated file list."

S5. Trace, verbatim from issue 10: "Parent concern: E3. One branch, one pull
request, one Conventional Commit work unit."

S6. File list, from `docs/proposals/v1-endpoint-pack.md` section 5, for this pattern:

```text
src/<module>/<module>.module.ts                  created or patched between markers
src/<module>/<operation>.controller.ts
src/<module>/dto/<input>.dto.ts                  zod schema plus a validation pipe
src/<module>/domain/<resource>.entity.ts
src/<module>/ports/<resource>.repository.ts
src/<module>/adapters/in-memory-<resource>.repository.ts
src/<module>/use-cases/<useCase>.use-case.ts
src/<module>/<resource>.errors.ts
test/<operation>.e2e-spec.ts
```

S7. From `docs/proposals/v1-endpoint-pack.md` section 3: "`add endpoint` refuses a
destination that is not a v1 project, and refuses to overwrite a file it did not
generate."

S8. From `docs/proposals/v1-endpoint-pack.md` section 9: "The in-memory adapter is a
v2 swap point only if the use case depends on the port. That is a design constraint
on the emitters, not a comment."

S9. From `docs/adr/0003-marker-based-module-patching.md`: the generator inserts only
between its own markers and aborts with the exact expected markers when they are
absent; a file without the generated header is never edited.

## Tasks

| ID | Task | Specs | Route | Commit |
| --- | --- | --- | --- | --- |
| T1 | Example document `docs/proposals/examples/v1/get-product.endpoint.json` for the pattern, with a story per acceptance criterion | S1, S3 | inline | one work unit |
| T2 | Two marker regions in the emitted `AppModule`, so a generated module can be imported and registered | S6, S9 | inline | one work unit |
| T3 | Multi-region patch: insert into several regions of one file with a single atomic write, no partial edit | S9 | inline | one work unit |
| T4 | The view model and file plan: document to identifiers, TypeScript types, imports and file paths | S1, S6 | inline | one work unit |
| T5 | The nine endpoint templates, rendered from the view model | S1, S8 | inline | one work unit |
| T6 | `add endpoint`: project preflight, identical-file skip, conflict refusal, render, write, patch, report | S7 | inline | one work unit |
| T7 | `docs-guard`, `README` and the proposal note for the shipped command | S1 | inline | one work unit |
| T8 | CI emits the endpoint into the generated project, then type checks, tests and builds it | S3, S4 | inline | one work unit |
| T9 | Tests: refusal battery, file list, idempotent second run, second endpoint on one module, emitted-project e2e | S3, S6, S7 | inline | one work unit |

## Log

L1. Verbatim request: "#22 mergeada, continua con #10".

L2. Decision, the example document. Issue 10 says "the example document for this
pattern", and `docs/proposals/examples/v1/` held only the `field-update` example, so
the pattern had no document to hold stories. T1 authors
`get-product.endpoint.json`: `GET /products/:uid`, resource `product` with the same
five fields as the existing example, use case `getProduct`, errors `PRODUCT_NOT_FOUND`
404 and `VALIDATION_FAILED` 400, three acceptance criteria (found, not found, missing
version header). The schema and the semantic gate accept it unchanged; no schema
change was needed, which is the point of declaring v1 compatible with the 1.1.0
vocabulary.

L3. Decision, registration. `AppModule` had one marker region, `providers`, and its
import block sat outside any marker, so a generated module could not be imported and
its routes never existed. Two regions were added to
`templates/init/src/app.module.ts.hbs`: `module-imports` around the import lines and
`module-registrations` around the entries of the `imports` array. Writing one region
and not the other would leave a file that compiles and does not serve the route, so
both edits are one write (T3).

L4. Decision, validation without a new init template. `main.ts` registers no
`ValidationPipe` and `class-validator` is not a dependency, so the DTO is a Zod
schema plus a `parse…` function that throws `DomainError("VALIDATION_FAILED")` with
its issues in `details`. That is the error contract the emitted `DomainErrorFilter`
already maps to 400, so a bad path parameter and a missing version header produce the
same shape a client already sees. No template outside the endpoint slice changed for
it.

L5. Decision, the use case depends on the port (S8). The port is an interface plus a
`Symbol` token, the adapter `implements` the interface, and the module registers
`{ provide: PRODUCT_REPOSITORY, useClass: InMemoryProductRepository }`. The use case
takes the port in its constructor, so swapping the adapter is one provider line, and
the e2e can seed through `app.get(PRODUCT_REPOSITORY)`.

L6. Decision, the module file is uniform. It is rendered with empty marker regions and
the endpoint's controller, providers and imports are inserted by the patcher, so the
first endpoint and the fifth produce the same shape and the second endpoint on one
module is the real test of the mechanism.

L7. Decision, conflicts. A target that exists without the generated header is refused
before any write (S7). A target that exists with the header and identical content is
skipped and reported as unchanged, so re-running the same document is a no-op. A
target that exists with the header and different content is refused as a conflict
rather than silently rewritten: the resource files are shared by every endpoint of
that resource, and the second document is not authoritative for them.

L8. Evidence, the emitted file list and the e2e output. Recorded in the pull request
body from the real run, not from the template names.

L9. Decision, three project files instead of one. Serving a route needs the
endpoint's module *and* its registration in `src/app.module.ts`, and an error code
answers its status only through `STATUS_BY_CODE`. So the emitter patches three files:
the endpoint module, `src/common/errors/error-status.ts` and the project module, in
that order, the project module last because it carries the entry that makes the route
reachable. It needed three new marker regions, which ADR `core.003` names as the way
to add one; recorded in `docs/adr/0004-endpoint-emission.md`. Only codes the map does
not already hold are inserted: `VALIDATION_FAILED` is in every generated project, and
a duplicate key in one object literal does not compile.

L10. Evidence, the shipped command on this branch. `npm run typecheck` 0, `npm run
build` 0, `npm test` 11 suites / 121 tests 0, docs-guard 0 over 29 changed paths. In
a project from this build: `init` created 21 files, `add endpoint` wrote 9 and
patched 2, `npx tsc --noEmit` 0, `npm test` 4 suites / 16 tests 0, the endpoint's own
suite playing the three stories in S3-S5. The first real run failed the `tsc` step
with escaped quotes in the DTO and a 4-argument `DomainError`; both are fixed and
pinned by tests (`&quot;` absent from a rendered file, the status living in the map).

L11. Deviation, caught by that run and recorded here. `@ApiResponse({ type: Product })`
does not compile: the entity is an interface, so it is a type and not a value. The
generated decorators carry the status and the description, and the shape stays in the
entity file; the proposal says OpenAPI is served from the decorators, and it still is,
with the resource documented by its file rather than by the decorator.

L12. Delivery shape. One branch, one pull request, seven commits, because the work
unit is 2456 authored changed lines and a single commit is not a reviewable slice. The
boundary is the one a reviewer reads it in: the regions and the patcher (471 lines),
the template set, the view, the plan, the emitter, the command, and the documentation.
Each of the seven was checked out on its own and passed `tsc --noEmit` and its test
suite before the next one was written.

L13. Finding, fixed before the work unit closed. The independent verifier compiled a
project with two documents that differ only in `operationId` and `path`: `add endpoint`
reported success, and the project did not compile, because the controller class and
the use case were both named from `useCase.name` while the file paths came from
`operationId`. The two identities are now kept apart - the HTTP surface from the
operation, the use case from the use case - which is what lets a second route bind a
domain operation an earlier document already wrote. Two tests pin it, and both failed
on the previous view. The same read found a task the plan claimed and this branch had
not done: `.github/workflows/ci.yml` now emits the example endpoint and a second route
that shares its use case, so the advisory job compiles two endpoints instead of one.
The proposal line that still promised a validation pipe was corrected: the DTO parses
the request itself, because the generated `main.ts` wires no pipe.
