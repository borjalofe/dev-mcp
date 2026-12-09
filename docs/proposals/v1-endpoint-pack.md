# v1 endpoint pack for REST APIs

Status: proposal; the contract loader and its semantic checks are implemented (issue 7), the project generator is implemented (issue 8), marker patching is implemented (issue 9), the `individual-query` emitter is implemented (issue 10), the `field-update` emitter is implemented (issue 11), the `collection-query` emitter is implemented (issue 13), and the `resource-create` emitter is implemented (issue 12). All four patterns of the subset below are emitted. This document narrows the scope of `mvp-generation-contract.md`; it does not replace it. The 17 sections stay as the v2 reference, and the v1 format is declared compatible with its vocabulary so a v1 document migrates without a rewrite.

Labels: **AGREED** is a human decision. **PROPOSED** is a reviewable technical choice. **PENDING** is unfinished work with a named gap.

## 1. Goal

Ship a public `@borjalofe/dev-mcp` that generates REST endpoints, and nothing else yet. Someone runs two commands, gets a NestJS project with working endpoints, and `npm test` passes offline without a database, Docker or network.

## 2. Scope decision

**AGREED:** v1 is self-contained (`init` emits a project, `add endpoint` adds endpoints) and stores data in memory behind a repository interface.

**AGREED:** REST only. The representation choice is a `const`, so a Siren project cannot be described and no Siren code path exists.

The reason for self-containment is structural, not aesthetic: in the 17-section contract an endpoint document references `useCase.mode: "existing"` and `body: "resource"` with neither shape defined. A standalone generator cannot resolve that, so v1 declares both inline.

| Kept from the main contract | Deferred to v2 |
| --- | --- |
| Contract-as-input, schema as the validation gate | CRUD resource generation once per resource |
| Endpoint as the generation unit | Relations: cardinality, ownership, generated SQL |
| Mandatory version header with 400 | Soft delete, restore semantics, `resource-delete` pattern |
| REST object container with `pagination` | Siren representation and actions |
| Domain error codes mapped to HTTP status | Import and export, retention, CSV encoding |
| Stories with acceptance criteria and examples | Query grammar beyond the four v1 patterns |
| Test-first acceptance and honest incompleteness | Prisma, PostgreSQL, migrations, Docker, Compose |
| ADR and README cadence | Git action pack, work-unit commits |
| | Authoring shorthand and per-operation presets |

## 3. Commands

```text
npx @borjalofe/dev-mcp init --name product-api [--dir .] [--version-header X-API-Version]
npx @borjalofe/dev-mcp add endpoint <document.json> [--print] [--dir .]
```

`--print` resolves the plan a real run would carry out and reports it in the run's own verbs: the files it would write, the files it would patch with the lines each patch would insert, and the files that already match. It applies the same refusals, so a destination that is not a v1 project, a module this tool did not write, or a file another endpoint owns is refused by `--print` exactly as by the run. It writes nothing. `add endpoint` itself refuses a destination that is not a v1 project, and refuses to overwrite a file it did not generate. Neither command runs a network request.

## 4. Generated project (`init`)

```text
package.json            nest, zod, swagger, jest, supertest
tsconfig.json           strict
jest.config.js          unit + e2e projects
src/main.ts             bootstrap, version guard, error filter, honest README banner
src/app.module.ts
src/version/            header constant, decorator, guard
src/health/             liveness and readiness
src/common/errors/      domain error, HTTP mapping, stable error body
src/common/http/        REST container with pagination metadata
test/smoke.e2e-spec.ts
README.md
```

No ESLint or Prettier in v1 on purpose: the quality gate is `tsc --noEmit` plus tests. Lint config is surface that does not make the generated API more correct.

## 5. Generated endpoint (`add endpoint`)

One endpoint adds one module slice, and rewrites only files carrying a generated marker:

```text
src/<module>/<module>.module.ts                  created or patched between markers
src/<module>/<operation>.controller.ts
src/<module>/dto/<operation>.dto.ts              zod schema, parsed in the DTO
src/<module>/domain/<resource>.entity.ts
src/<module>/ports/<resource>.repository.ts
src/<module>/adapters/in-memory-<resource>.repository.ts
src/<module>/use-cases/<useCase>.use-case.ts
src/<module>/<resource>.errors.ts
test/<operation>.e2e-spec.ts
```

**DECIDED, and the riskiest part of v1:** module patching is marker-based, not AST-based. Generated modules carry `// dev-mcp:providers:start` and `// dev-mcp:providers:end`; the generator inserts only there and aborts with the exact expected markers when they are absent. An AST rewrite would silently reformat a file the human owns. Implemented in issue 9 and recorded in `docs/adr/0003-marker-based-module-patching.md`, together with the generated header that marks a file as one this tool wrote.

**DECIDED in issue 10:** emitting one endpoint patches three files the project already owns, not one. The endpoint's own module file gains its controller and provider entries, `src/common/errors/error-status.ts` gains the code-to-status pairs the document declares (a code the map already holds gets no second entry, because a duplicate key in one object literal does not compile), and `src/app.module.ts` gains the module import and its registration. The route is served only when all three landed, so they are applied in that order, the project module last. Recorded in `docs/adr/0004-endpoint-emission.md`.

**DECIDED in issue 11:** the nine files above are not one pattern's files. Four of them belong to the resource - the entity, the port, the adapter and the module - and are rendered identically by every pattern, so the second endpoint on a resource finds them unchanged instead of colliding under its own name; the errors file follows the use case, as issue 13 records below. A pattern decides two of them - the use case and the e2e test - and those live in `templates/endpoint/<pattern>/`. The DTO and the controller are one template each and read the pattern from the view: `field-update` answers `PATCH` with a body, and the body is validated with the type the document declares rather than the text carrier a path uses. The port gains `save` beside `findBy<Identifier>`, because an update writes through the port and never through the adapter.

OpenAPI is served at runtime from the decorators. No static document is written, so it cannot drift from the code.

**DECIDED in issue 13:** `collection-query` is the third emitted pattern. It answers `GET /<pluralName>` with the project's own container, `{ items, pagination }`, where `pagination` is `{ page, pageSize, total, totalPages }`. The route takes no path parameter and declares no 404 error: a collection has no identifier and no single missing resource, so a document that declares either is refused by name.

**DECIDED in issue 12:** `resource-create` is the fourth and last pattern. It answers `POST /<pluralName>` and returns 201 with the stored resource. The v1 path carries no trailing slash, unlike the v2 reference at `docs/proposals/mvp-generation-contract.md:149`, because every other v1 example names the resource without one; the status and the two failure cases come straight from that line. The route declares no path binding and no 404, refused by name for the same reason a collection refuses them: the record it names does not exist yet.

**DECIDED in issue 12:** the body is the writable projection of the resource - every field that is neither `generated` nor `readonly` - so a client cannot set its own identifier. The use case assigns the generated fields (`uuid` and `string` take `randomUUID()`, `date` takes `new Date().toISOString()`), and a generated field of any other type is refused as `unsupported-generated-field` rather than filled with a value no reader could explain. A required field that is neither generated nor bound is `incomplete-create-body`, because the generated record would carry a hole the type system cannot see.

**DECIDED in issue 12:** a `unique` field is a storage rule the route has to answer, so the document must name exactly one 409: no declared 409 is `missing-conflict-error`, two unique fields or two 409 codes are `ambiguous-conflict-error`, and a 409 on a resource with no unique field is `unexpected-conflict-error`. The check reuses the port's `page` with a one-record filter instead of adding a method, so the port keeps three methods and the file the three earlier patterns render stays byte-identical. A generated code (`PRODUCT_SKU_TAKEN`) reaches the status map through the existing marker edit.

**DECIDED in issue 13:** the errors file is named after the use case, not after the resource. Its content is the set of failures one use case names, so a resource-wide name gives one path to every route of the resource and the first document whose error set differs - a collection, which answers no 404 - collides with its own siblings. Naming it after the operation would be worse: two routes may bind one use case, and each would rewrite the other's file. The resource keeps the entity, the port, the adapter and the module, which every document renders identically.

The query grammar is fixed by the pattern, not declared per document, and comes from the generated project's `pagination.ts` plus the fields the resource declares:

```text
GET /<pluralName>?page=<n>&pageSize=<n>&q=<text>&sort=<field>:<asc|desc>&filter.<field>=<value>
```

| Parameter | Accepted values | Answer when refused |
| --- | --- | --- |
| `page` | integer, 1 or greater; default 1 | 400 `VALIDATION_FAILED` |
| `pageSize` | integer, 1 to 100; default 25 | 400 `VALIDATION_FAILED` |
| `q` | text, matched as a case-insensitive substring over the resource's `string` and `email` fields | nothing to refuse: a query that matches no record is an empty page |
| `sort` | `<field>:asc` or `<field>:desc` for a declared resource field | 400 `VALIDATION_FAILED` |
| `filter.<field>` | equality for any declared field, after the field's type coerces the text value | 400 `VALIDATION_FAILED` |

An out-of-range page, size, sort field or sort direction is refused, never clamped: answering 200 with a page the client did not ask for hides the mistake. A filter whose text the field's type cannot coerce is refused the same way.

The surface is derived from `resource.fields`, so two documents for the same resource cannot produce two grammars, and a field added to the resource becomes sortable and filterable without a second declaration. Search, filter, order and slicing live in the in-memory adapter behind one port method, `page(query)`, so a database adapter replaces that method without touching the use case. Example: `docs/proposals/examples/v1/list-products.endpoint.json`.

## 6. Input format

Schema: `docs/proposals/v1-endpoint.schema.json`, format `0.1.0`, one document per endpoint. Example: `docs/proposals/examples/v1/set-product-active.endpoint.json`.

A document declares `project`, one `endpoint` with its `resource`, `useCase`, `request`, `responses`, and `stories`. The resource and the use case are inline, which is the one deliberate departure from 1.1.0. Field vocabulary (`valueType`, `requestBinding`, `response`) is reused unchanged.

**AGREED pattern subset:** `individual-query`, `collection-query`, `resource-create`, `field-update`. Methods are `GET`, `POST` and `PATCH`. `DELETE` is excluded because soft delete is a resource invariant, and a v1 endpoint has no resource lifecycle to inherit.

## 7. Verification, and what makes it credible

- Generated project: `tsc --noEmit` clean, `npm test` green with unit and supertest e2e tests booting Nest with the in-memory adapter. Measured on a project `init` created and `add endpoint` extended: four suites, sixteen tests, three of them the endpoint's own stories.
- Generator: golden test proving a fixed document produces byte-identical output, plus a rejection battery on the schema so the gate can fail.
- Refusal test: a non-empty destination and an unmarked module are both rejected, with no partial write.
- No network, no database, no Docker in any check.

## 8. Definition of done for the public release

**AGREED:** package name `@borjalofe/dev-mcp`, license MIT, version `0.1.0`, public npm.

Mitigations for the longer invocation: the README shows the full scoped command, and a `bin` entry named `dev-mcp` keeps local usage short once installed. The unscoped `dev-mcp` was unclaimed at check time and was declined, so `npx dev-mcp` is not the documented path.

The scope must exist on npm under the `borjalofe` account before OIDC trusted publishing can be configured; creating the scope is part of the release step, not of implementation.

Remaining release work: README with the three-command demo over the patterns that exist, and OIDC trusted publishing. The CI gate is not release work any more: it exists since the package skeleton work unit and runs for every pull request. Publishing, tagging and any push remain human decisions.

## 9. Costs and risks

- Nothing persists. The README must say it in the first paragraph, and no endpoint may imply durability.
- One module per endpoint, so a second endpoint on the same module is the first real test of module patching.
- The in-memory adapter is a v2 swap point only if the use case depends on the port. That is a design constraint on the emitters, not a comment.
- A public v1 with an empty claim gets reviewed once. Everything above must actually run before the release.

## 10. Open decision

**RESOLVED:** authorization to start implementation was granted for the package skeleton only (issue 6). The remaining steps of section 11 are not authorized yet, and creating a package directory needs `npm install`, which that authorization covers for this work unit alone.

Resolved: package name `@borjalofe/dev-mcp`; license MIT.

## 11. Implementation plan, pending authorization

Order matters: each step is verifiable alone, and the riskiest step comes before the parts that depend on it.

1. Package skeleton: `package.json` with the pinned matrix, `tsconfig` strict, jest, `bin` entry. Done in issue 6, with every dependency pinned to an exact version and no range:

   | Role | Package | Pin |
   | --- | --- | --- |
   | Runtime | `@modelcontextprotocol/sdk` | `1.32.2` |
   | Runtime | `ajv` | `8.20.0` |
   | Runtime | `handlebars` | `4.7.10` |
   | Runtime | `node-plop` | `0.32.3` |
   | Runtime | `zod` | `4.6.7` |
   | Toolchain | `typescript` | `6.0.2` |
   | Toolchain | `jest` | `30.5.2` |
   | Toolchain | `ts-jest` | `29.4.15` |
   | Toolchain | `@types/jest` | `30.0.0` |
   | Toolchain | `@types/node` | `22.20.7` |

   Node is pinned to `22.23.5` in `.nvmrc` and in `engines`, and CI reads it from `.nvmrc` so the two cannot drift. The Prisma, PostgreSQL, NestJS and Docker pins in `mvp-generation-contract.md` stay v2-only: v1 installs none of them. `node-plop` replaced `plop` in issue 8: the `plop` package is the CLI around the engine and has no programmatic entry point, so the generator drives the engine directly. Rationale and probe evidence: `odd/tasks/issue-08-init.md`, decision D1.
2. Document loader and validator: schema load, format check, semantic checks from section 7, one clear error message per violation. Done in issue 7: `ajv` validates against the published schema, the schema ships with the package with a byte-identity test, the semantic checks live in `src/contract/semantics.ts`, and every violation carries a JSON Pointer. The mutation table and its evidence are in `v1-validation-report.md`. The decision behind it is ADR `core.001`.
3. `init` with the fixed project template set, then a golden test on the emitted tree. Done in issue 8: `node-plop` renders 21 Handlebars templates into a staging directory and copies them only after the destination passed pre-flight, so a non-empty destination or an existing `package.json` is refused with nothing written. The emitted tree is pinned byte for byte in `test/golden/init/`, the template set ships inside the package, and a generated project installs, type checks, tests and builds green against the real registry. The generated project is ESM because NestJS 12 is ESM only; decisions and evidence are in `odd/tasks/issue-08-init.md`.
4. `add endpoint` emitters for one pattern, with the module-marker insertion and the refusal paths (unmarked module, non-empty destination, file not generated by this tool).
5. Remaining three patterns, each with its e2e test against the in-memory adapter.
6. `--print` dry run and the resolved file list.
7. MCP surface: the two operations exposed as tools, sharing one core with the CLI.
8. The two ADRs (contract-as-input, done in issue 7; marker-based module patching), and the README demo once the commands exist. CI on Node 22 is done: it entered with the package skeleton, not at the end.

Steps 1 to 4 produce the first demonstrable release candidate; step 7 gates the MCP claim, which is the product name.
