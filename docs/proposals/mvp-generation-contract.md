# Reviewable MVP generation contract

Status: DRAFT. This is a design proposal, not an implemented MCP or evidence of a generation run.

Scope note: a narrower first release is proposed in [v1 endpoint pack](v1-endpoint-pack.md). It ships the REST endpoint generator only, with an inline resource and use case, and defers everything else in this document to v2. This document stays the reference for v2; it is not superseded in its own scope.

The MCP captures and refines requirements, then uses PlopJS to generate known patterns through Handlebars templates. This proposal records the agreed contract for the initial stack, the generated application conventions and the operational pipeline. Endpoint and feature generation are specified here as contract shapes; the machine-checkable schema in this slice covers the CRUD variant only.

## Review path

1. Review agreed scope, the mode/override rules and the three generation kinds.
2. Review the generated-application conventions: HTTP semantics, relations, queries, import/export.
3. Review the operational pipeline: image stages, health contract, dependency matrix, distribution and CI.
4. Read the [product contract](examples/product.contract.json) alongside the [JSON Schema](generation-contract.schema.json).
5. Read the [validation evidence and limitations](validation-report.md).
6. Approve or amend the proposal before implementation or backlog publication.

Labels: **AGREED** preserves a human decision; **PROPOSED** is a reviewable technical choice; **PENDING** identifies missing evidence or specification. Schema conformance does not imply semantic validity or successful generation.

A label records a decision, never an execution result. Nothing in this document has been built, installed, published or run.

## 1. Agreed scope

| Area | Agreement |
| --- | --- |
| Initial target | NestJS, Prisma, PostgreSQL, TypeScript, Zod; modular layered architecture. |
| Separation | MCP validates/orchestrates; generic Plop processes order work; profiles resolve stack/architecture conventions and integration actions; Handlebars defines concrete implementation. |
| Project model | Create own scaffolded projects and extend them with new elements. No silent replacement of existing code. |
| Generators | CRUD, endpoint, feature. An endpoint may expose an existing use case or create one. A feature is a use case with an explicit contract. |
| Unsupported business logic | Return a task for another agent, with contract references, expected files and acceptance tests. Do not invent behavior or declare completion. |
| Effects | PostgreSQL only in the MVP; multi-resource transactions supported. Authentication, authorization, multitenancy, external integrations and background jobs are excluded. |
| Project shape | A single NestJS application per generated project, not a monorepo. |
| Project infrastructure | The whole project runs with Docker Compose, backed by a multistage image pipeline, PostgreSQL, Prisma and an initial migration, quality and test tooling, CI and Git hooks, logging, versioned health endpoints and documentation. |
| Documentation | OpenAPI, a separate linked Arazzo document, the ADR structure with real technical rationale, a README when absent, and run/configuration/testing/extension guidance. |
| Git prerequisites | Existing repository, remote and work branch. Creating repositories and task branches belongs to future libraries. No default-branch publishing or force push. |

## 2. Three phases and two entry modes

**AGREED:** capture requirements -> refine requirements -> generate. There is no separate mandatory technical-design phase between refinement and generation.

| Mode | Inputs | Behavior |
| --- | --- | --- |
| From scratch | No saved contract or optional overrides | Run capture and refinement; generate from their resulting JSON. |
| Regeneration | Prior contract JSON; optional profile and architecture | Validate and resolve the target, then generate without repeating the conversation. Destination must be new or empty. |

For each optional target parameter independently: **explicit argument > corresponding contract value**. Validate explicit values; invalid values are errors, not a reason to fall back. If neither source supplies a required value, report it before writing. Keep the original JSON unchanged; report effective values and their sources.

The example has contract defaults at `project.profile` and `project.architecture`. Overrides are invocation inputs, not edits to the saved contract. The present implementation scope supports only the initial combination, even though the input boundary permits overrides.

**APPROVED destination rule:** ignore only `.git` metadata when checking an otherwise empty working tree, reconciling regeneration with the required existing repository. Do not clear files, trust a previous generated-file manifest as permission to overwrite, or treat a previous nonempty output as empty. Adding a new element to an existing known project is a separate operation, not regeneration.

Reusable JSON supplied by a human is supported; a durable artifact catalog is future work. Minimal recovery state for an interrupted operation is a separate requirement, not a full artifact repository.

## 3. Contract artifacts and validation boundary

- [generation-contract.schema.json](generation-contract.schema.json): JSON Schema Draft 2020-12.
- [examples/product.contract.json](examples/product.contract.json): illustrative product requirements and stories, not globally mandated fields.
- **APPROVED:** `schemaVersion: "1.1.0"`, identifier kept outside `fields`, camelCase property names, stable story/criterion IDs, explicit fixed policy values in saved contracts for reviewability. Version 1.0.0 validated the CRUD shape alone. Version 1.1.0 adds the feature and endpoint kinds; the CRUD shape itself is unchanged, so an existing 1.0.0 document only needs its version restamped, which the same CRUD rules then validate. The version is a single accepted value on purpose: a per-kind version map would let one document claim shapes the proposal has not specified.
- Initial field types: `boolean`, `date`, `email`, `number`, `string`, `uuid`. Array/read-only/generated/required metadata is retained. Type helper flags and `hasDefault` are derived; an actual default is stored as `defaultValue`.
- **APPROVED:** optional `isArray`/`nullable` default false; required `required` describes request presence, independently of nullability. `date` is ISO 8601 date-time at the wire boundary; domain conversion is explicit. Strict JSON input never silently coerces strings to numbers. CSV conversion is explicit.
- Defaults must match field type, array shape and nullability. Generated/read-only fields cannot be supplied as write inputs. Exact create/update/read schemas are derived, not conflated with Prisma records.
- JSON Schema checks structure, fixed policy values and local types. Runtime semantic validation must additionally check unique field names, identifier collisions, references, supported profile/capabilities, field visibility/search/sort compatibility and destination/project permissions.
- Version compatibility/migration policy follows SemVer: minor and patch releases preserve backwards compatibility within a major version and can trigger a regeneration; a different major version is an error escalated to human reinterpretation, never an automatic migration.

The sample SKU/name/weight/active fields are illustrative. Zero weight is valid because no positive-weight rule was requested; `false` is a valid boolean, not absence. Sample uniqueness is a product requirement, not a rule for every string field.

## 4. Generation kinds

**AGREED:** the contract is a discriminated union on `kind`: `crud`, `feature`, `endpoint`. The three variants share `schemaVersion`, `project` and `stories`. Every object shape is closed and additional properties are rejected.

Cross-variant semantic rules that JSON Schema cannot express are mandatory before generation: unique names and identifiers, resolvable references, a supported pattern for every feature, compatible endpoint bindings, and no capability claimed beyond the initial catalogue. Invalid or ambiguous references are rejected before any write.

**AGREED:** authoring shorthand never reaches the saved contract. A named preset expands once, at write time, into a complete document; only resolved documents are stored, reviewed and generated from. The contract format therefore keeps `schemaVersion` 1.1.0, because the stored shape does not change. Section 4.4 fixes the rule, its determinism requirement and the alternative that was rejected.

Reviewable examples of the two added shapes: [set-product-active.feature.json](examples/set-product-active.feature.json) and [set-product-active.endpoint.json](examples/set-product-active.endpoint.json). They share the project block of the CRUD example and illustrate only what is written below.

### 4.1 Feature

A feature is a module use case independent of any transport. **AGREED** properties:

| Property | Meaning |
| --- | --- |
| `name` | Stable use-case identifier. |
| `module` | Owning module. |
| `input` | Named value definitions with types and presence. |
| `output` | `fields`, `resource` (single or collection) or `none`. |
| `resources` | Resources read or written, with declared data effects. |
| `transaction` | Whether execution must be atomic. |
| `implementation` | `pattern` or `handoff`. |
| `errors` | Domain error codes with conditions. |

- Input and output reuse the CRUD value metadata where it applies and omit persistence-only flags such as uniqueness and visibility.
- Output is limited to the six supported types, arrays, nullability and resource references. **Arbitrary nested objects are not supported initially.**
- `resources` declares data effects. It is not user authorization; authorization is out of scope for the MVP.
- An unsupported behavior uses `implementation.strategy: "handoff"` and produces a task. An unknown requested pattern is a capability error, never a silent behavioral substitution.

**AGREED initial pattern catalogue**, each with explicitly defined parameters and guarantees:

1. Individual resource query.
2. Collection query.
3. Resource creation.
4. Field update on an individual resource.
5. Transactional composition of supported operations.

**PENDING:** the closed parameter and guarantee list for each pattern. Illustrative only, and not an existing capability: `resource.updateFields`. Every pattern must state its idempotency behavior and grant no transactional guarantee it does not implement.

### 4.2 Endpoint

An endpoint is the HTTP adapter. **AGREED** properties: `operationId`, `module`, `method`, `path`, `useCase`, `request`, `responses`.

- `useCase.mode: "existing"` references a feature; `"create"` embeds the same feature definition shape. An endpoint-created use case is independently reusable and belongs to the module, never to private controller logic.
- Request bindings declare source, name and target input; value types derive from the use case, not from a second declaration.
- Success representation follows the project's representation choice. Errors translate domain codes to HTTP status. Version and validation behavior are inherited.
- Required semantic checks: route and method collisions including CRUD-generated routes, unique `operationId`, complete input and path bindings, compatible status/body/error mappings, and no state mutation through `GET`.

Illustrative and **not generated**: `products.setProductActive` takes `uid` and `active`, reads the resource, writes one field in a transaction and reports `PRODUCT_NOT_FOUND`; its endpoint is `PATCH /products/:uid/active` with 200 on success and 404 on a missing resource.

### 4.3 Incomplete generation

When the required logic is not supported, the generator may emit contracts, tests and documentation, but the result is explicitly marked incomplete. It must not emit an executable route that pretends pending logic works, and no test may be reported as passing.

### 4.4 Authoring shorthand and generation units

Two mechanisms are easy to confuse and are kept separate on purpose: shorthand is an input convenience, generation units are an implementation contract. Neither adds a persisted macro.

**AGREED, shorthand:**

- Inputs may accept a named preset instead of a fully written document: a `crud` preset that emits the complete CRUD document, and per-operation presets that emit one endpoint together with its use case.
- Expansion runs once, at write time. The artifact that is saved, reviewed and generated from is the resolved document. A shorthand never appears in a stored contract.
- The stored document records no preset name and no expansion identifier. It is complete and self-describing, so generation replays from the document alone. Storing the preset name would make every existing project depend on that preset never changing.
- Precedence follows the existing rule: an explicit argument wins over a preset default, and an invalid explicit value is an error that never falls back to the preset.
- A shorthand is invalid input to the generator. Only resolved documents are accepted, so no unresolved macro can reach generation.
- Determinism is the point of the design: a fixed shorthand input must produce a byte-identical resolved document, pinned by a golden test. A changed preset is then a visible change in every document it would have produced, never a silent change in generated output.

**AGREED, generation units:**

- `crud` and `endpoint` documents generate through the same emitters for the operations both can express: create, retrieve, list and update.
- `delete`, `import` and `export` stay CRUD-only units until a delete pattern and an endpoint-expressible transfer representation exist. This limits how much of the pipeline is shared today; it is not a prerequisite for accepting shorthand, because nothing about a stored document changes.
- `--print` renders the resolved unit list before any write, and the same list appears in the generation report, so a reviewer sees what will be emitted instead of trusting the shorthand.

**REJECTED:** persisting the shorthand as a contract-level macro. It would move resource-level invariants into per-endpoint copies: identity, unique-value reservation under soft delete, deletion visibility across reads, search and export, the query surface and the transfer protocol. It would also require a conflict rule between a macro and explicit documents, and would make every stored contract depend on an expander that never changes. Revisit only when a delete pattern, endpoint-expressible import and export, and that conflict rule all exist.

## 5. CRUD and HTTP semantics

**AGREED operations:** create, retrieve, list, partial update, soft delete, import from file, export to file.

| Operation | Route for the sample | Success and error details |
| --- | --- | --- |
| Create | `POST /products/` | 201; 400 invalid input; 409 unique conflict. |
| Retrieve | `GET /products/:uid` | 200; 404 missing or logically deleted. |
| List | `GET /products/` | 200 object container with pagination metadata. |
| Partial update | `PATCH /products/:uid` | 200; only sent writable fields; 400/404/409 as applicable. |
| Soft delete | `DELETE /products/:uid` | 204; repeated delete 404. |
| Import | `POST /products/import` | 200 with per-record results; 400 unusable file; 409 conflicting key or concurrent execution. |
| Export | `GET /products/export` | Attachment in the selected format with all matching records. |

**AGREED:** `X-API-Version` is mandatory. Absence, a malformed value or an unsupported value returns **HTTP 400** with a documented error code. Supported versions are explicit in the project contract.

**AGREED exemption:** the operational health endpoints in section 9 are not operations of the versioned API and do not require `X-API-Version`. Without this exemption the container health check would receive 400 and the image would report itself unhealthy.

## 6. Deletion and relations

**AGREED:** logically deleted rows are excluded from reads, list, search and export, and are treated as nonexistent for modification. There is no restore API. Unique values stay reserved after deletion; the database and the application coordinate this so the reservation is not merely conventional.

**AGREED relation policies**, applied to the application and the database together. SQL physical `ON DELETE` does not implement these soft-delete updates and must not be treated as their implementation:

| Policy | Behavior |
| --- | --- |
| Nulling | Unlink nullable references. |
| Cascade | Soft-delete dependent records. |
| Blocked | Reject while active dependents exist. |

Further **AGREED** rules: new references may target only active records; `N:M` relations use join tables without attributes; a relation carrying attributes becomes an explicit resource; cascade cycles are rejected in the MVP.

**PENDING:** the cardinality, ownership and key shape of the relation schema, and the generated SQL that keeps unique reservation consistent with soft deletion.

## 7. Representation and queries

**AGREED:** the API variant is selected per project. Both conventional REST and Siren collections have an **object root**; single-resource responses remain objects.

- **APPROVED conventional container:** `items` plus `pagination`.
- Siren: `application/vnd.siren+json`, entity properties, embedded entities with relations, links and state-appropriate actions. Explicit action request media types avoid relying on Siren's form-encoding default. A generic `_links` wrapper is not Siren.
- File exports are JSON/CSV representations of the filtered dataset, not HTTP Siren collection documents.
- Page-based pagination; partial string filters; date and number ranges; boolean filters; partial or exact search across all or a selected subset of searchable fields; sorting on visible fields ASC/DESC.
- **AGREED composition:** AND between field filters, OR between searched fields, then filters AND search.

**AGREED query syntax:**

```text
?filter.weight.gte=0
?filter.active.eq=false
?search=box
?searchFields=sku,name
?sort=name:asc
?page=1&pageSize=25
```

**APPROVED defaults:** page 1, page size 25, maximum page size 100; inclusive range bounds; UUID ascending as the default order and final tie-breaker; case-insensitive and accent-sensitive text matching.

**AGREED search compatibility:** a global search silently omits fields incompatible with the supplied value; explicitly selecting an incompatible field in `searchFields` is a 400. Non-text search requires canonical typed equality and documented conversion, never arbitrary SQL casts or an ad-hoc expression language. Unknown, hidden or incompatible query fields and operators are rejected.

**PENDING:** the exact grammar, the allowed conversions per type, and parameter validation messages.

## 8. Import and export

**AGREED formats:** JSON and CSV; UTF-8; ISO 8601 dates; nonregional decimal numbers; lowercase `true`/`false`. Regional formats are never guessed.

**AGREED limits, identical in both directions:** 10 MiB, 10,000 records and 60 seconds of processing or preparation per request. One concurrent execution of the same import is permitted. These are documented configurable defaults and are never raised automatically.

### 8.1 Import

Synchronous, partial and resumable. **AGREED protocol:** the client operation key binds to resource, contract identity, effective API version, format and the immutable uploaded bytes. A content digest detects mismatches. Each record is identified by its original row identity. Accepted-row creation and its checkpoint are atomic. Repeating identical bytes resumes or returns the existing results without recreating accepted rows. Different bytes, including a corrected file, require a new operation. A key reused with conflicting content is rejected.

- Valid records are accepted; invalid and duplicate records are reported individually. Infrastructure interruption is not a row validation error.
- Size, syntax, header and record count are checked before any write. A timeout preserves checkpoints and leaves the operation incomplete.
- The original upload is not retained between requests; the client resends the same bytes.
- **AGREED retention:** incomplete operations and checkpoints expire 7 days after last activity; completed detailed results expire 30 days after completion; the minimal operation record of key, digest and state is not automatically deleted in the MVP, so an expired key can never appear to be new. Resume of an expired operation returns **410 Gone** and never restarts automatically.

**PENDING:** the exact shape of the tracking and status API.

### 8.2 Export

**AGREED:** export covers every row matching the filters, search and sort, not the displayed page, in a deterministic order, under a snapshot-consistent PostgreSQL read. The complete file is prepared under bounded memory and temporary storage, and the transaction closes before the download. Exceeding records, size or time fails explicitly, deletes the temporary file and never delivers a truncated file as complete. Temporary files are removed after transfer or failure.

Equal limits do not waive validation or uniqueness and are not a promise that any exported file can be safely reimported.

### 8.3 Purpose and projections

**AGREED:** `purpose=analysis|reimport` is required and has no default.

| Purpose | Content |
| --- | --- |
| `analysis` | Visible read fields, including visible generated and readonly data. |
| `reimport` | Creation-writable projection, excluding generated identifiers, readonly and internal fields. Creates new records; it is not a restore or an update. |

Forbidden fields are rejected, never silently discarded: a prohibited CSV header rejects the whole file before any write, and a prohibited JSON property rejects the affected row.

### 8.4 JSON file envelope

**AGREED:** the JSON file is a versioned object with `records` and metadata, distinct from both the REST container and the Siren document. **PENDING:** its field list.

### 8.5 CSV encoding

**AGREED exact rules:**

- Null sentinel is the literal `\N`.
- A string beginning with `\` gains one extra leading backslash; import removes one. Any other single-backslash prefix is rejected as noncanonical. Quoting `\N` alone does not make it a literal value.
- Empty string is `""`; arrays are JSON-encoded inside a CSV-escaped cell; string whitespace is preserved.
- Export is UTF-8 without BOM; dates are normalized to UTC; booleans are exactly `true`/`false`; decimals use a point and no grouping; `NaN` and infinities are rejected.

Required round trips: null, empty string, empty array, quotes, commas and the literal sentinel.

| Value | CSV cell |
| --- | --- |
| null | `\N` |
| literal `\N` | `\\N` |
| literal `\ruta` | `\\ruta` |
| empty array | `[]` |
| `a"b` | `"a""b"` |
| `a,b` | `"a,b"` |
| `["a","b"]` | `"[""a"",""b""]"` |

## 9. Image pipeline and runtime

**AGREED:** the generated project uses a single multistage Dockerfile with a gate that must pass before any runtime image exists.

```text
base -> deps -> builder -> security-check -> evidence -> production-<stack>
```

- `deps` installs from `package.json` and the lockfile with `--frozen-lockfile`; the runtime needs an explicit production-only dependency tree, because a compiled `dist/` does not bundle dependencies.
- `builder` compiles TypeScript and runs `prisma generate` as an explicit step. The Nest build does not include it, and the generated client does not exist until it runs.
- `security-check` proves the file scan and the unit suite with coverage. It fails closed: a missing test script, a failing suite or a missing coverage report aborts the build. There is no degraded state and no bypass argument.
- `evidence` verifies the report manifest and accepts only a passing gate. Runtime targets copy reports and artifacts from `evidence`, never from the build workspace.
- Each runtime target declares artifacts, entrypoint, port, health check, a non-root user and a size budget, and asserts structural invariants such as absent build caches. The initial profile ships `production-nestjs` with entrypoint `dist/main.js`; a Next.js standalone target is a separate target of the same pipeline, not part of this profile.
- Monorepo mechanics from the reference disappear: no `APP_NAME`, no `turbo.json` copy, no telemetry variables, one `package.json`, and single `coverage/` and `test-results/` roots.

**AGREED base image:** a glibc Debian base, `bookworm-slim` for runtime stages and the full image only for stages that compile. This is compatible with Prisma 7, whose default `prisma-client` generator is Rust-free and connects through the `PrismaPg` driver adapter over `pg`; `binaryTargets` belongs to the legacy `prisma-client-js` path.

**AGREED toolchain containment:** no build tools in `base` or in any runtime target. Alpine shims, a shell, `curl` and `git` are not added without a demonstrated need; if a native addon ever requires compilation, the toolchain is installed only in the build stage. The generated image adds `init: true` in Compose if process reaping is ever required.

**AGREED entrypoint:** an exec-form `CMD` that runs Node directly. No generated shell wrapper. Node is then PID 1 and receives `SIGTERM`, which allows graceful shutdown and pool closure.

**AGREED health contract:**

| Endpoint | Checks | Consumer |
| --- | --- | --- |
| `/health/live` | The process serves HTTP. No database access, constant cost. | Docker `HEALTHCHECK`, container restart |
| `/health/ready` | `SELECT 1` against PostgreSQL with an explicit short timeout. | Compose, orchestrator, CI smoke |

- `ready` returns 503 when the check fails, with a minimal body and `no-store`.
- Docker health checks `live`, so a database outage does not restart the application in a loop.
- Both endpoints are exempt from `X-API-Version` and are documented outside the versioned OpenAPI operations.
- The image pipeline also generates `docker/docker-bake.hcl` and a `.dockerignore`, and pins the package manager through `packageManager`.
- Applying migrations to a non-test database is a separate explicitly controlled operation, not an automatic generation side effect.

**Reference artifacts (written, not yet produced by a template):** the Dockerfile, bake file, Compose file and `.dockerignore` this section describes exist as hand-written references under [assets/generated-project](assets/generated-project/), at the paths the generated project uses. They are the specification a template must reproduce, edited by a human until now; nothing renders them yet and no image was built from them.

**AGREED secret scanning, two layers:** a file-rule scan inside the gate for anything that could reach the image, and a content scan over versioned files in CI, where the repository is available. Content scanning uses a pinned tool; pattern matching reduces risk and never proves absence.

**AGREED gate scope:** unit tests inside the image build; integration and end-to-end tests against a real PostgreSQL instance run in CI and in Compose, where a database exists.

## 10. Dependency matrix, distribution and CI

**AGREED** initial matrix, pinned rather than floating. Metadata compatibility is not functional proof, and the combination has not been executed.

| Component | Version |
| --- | --- |
| Node.js | 22.23.5 |
| PlopJS | 4.0.5 |
| `plop-actions-git` | 0.2.2 |
| Handlebars | 4.7.10 |
| MCP TypeScript SDK | 1.32.2 |
| TypeScript | 6.0.2 |
| Zod | 4.6.7 |
| NestJS | 12.6.3 |
| Nest CLI | 12.0.15 |
| Prisma CLI, Client, `@prisma/adapter-pg` | 7.10.1 |
| PostgreSQL | 18.7 |

TypeScript 6.0.2 is chosen because the Nest CLI pins `~6.0.2`; the newest published major is not adopted ahead of the toolchain that consumes it. Prisma's `latest` tag points at a release candidate, so the stable line is pinned explicitly. Secondary dependencies and the lockfile are fixed during implementation, not here.

**AGREED distribution and execution:**

- Package `@borjalofe/dev-mcp`, published publicly to npm.
- Invocation through `npx` with a concrete version in the instructions, never a floating tag.
- Local transport is stdio.
- The MCP repository and the generated projects live on GitHub, and CI runs on GitHub Actions.
- Publication runs from CI through npm trusted publishing over GitHub OIDC, with no stored long-lived token.
- A release requires a version tag, green checks, an exact match between tag and package version, and publication of the artifact that was tested rather than a rebuild.

Publication design is approved. Registry name availability, trusted-publisher configuration and host protection are **PENDING** verification, and nothing has been published.

## 11. Expected project and artifacts

When the base project is absent, bootstrap Compose, the image pipeline, NestJS, Prisma/PostgreSQL, quality and test setup, CI and hooks, logging and health endpoints, and the documentation structure. When adding a new resource, reuse verified compatible base infrastructure rather than duplicate it. Shared-file conflicts are detected before integration.

Illustrative generated resource layout (APPROVED):

```text
src/modules/products/
  products.module.ts
  products.schemas.ts
  products.controller.ts
  products.service.ts
  products.persistence.ts
  products.query.ts
  products.siren.ts
  products.import.ts
  products.export.ts
prisma/schema.prisma
prisma/migrations/<migration>/migration.sql
test/integration/products.persistence.spec.ts
test/e2e/products.e2e-spec.ts
docker/Dockerfile
docker/docker-bake.hcl
docker-compose.yml
docs/openapi/openapi.yaml
docs/workflows/products.arazzo.yaml
docs/products.md
```

Unit specs accompany their implementation files. Import, progress and serialization infrastructure may be shared at project level; exact paths are not a commitment to duplicate it per module. Generated migrations are artifacts; applying them is a separate controlled operation.

## 12. Traceability and test-first acceptance

Every criterion references a resolved contract document. A shorthand is never a criterion target, because a criterion attached to a preset would keep pointing at a preset that may change while the stored document does not.

| Criterion in the example | Required observable proof |
| --- | --- |
| P-CREATE | A valid create persists data and returns its UUID; false, zero and permitted empty strings are preserved. Unit, PostgreSQL integration and HTTP e2e. |
| P-UNIQUE | A duplicate SKU is rejected with no extra row and no unintended update; a deleted SKU remains reserved. Integration and e2e. |
| P-QUERY | Page boundaries, filters AND search, search fields OR, visible sorting and object container. Unit, integration and e2e. |
| P-PATCH | Only sent writable fields change; false and zero are preserved; omitted fields are unchanged. All applicable levels. |
| P-DELETE | A deleted resource is absent from read, list, search and export, and its unique values stay reserved. Integration and e2e. |
| P-IMPORT | Mixed valid and invalid input produces exact results and counts, and a resumed interruption creates no duplicate. Unit, integration and e2e. |
| P-EXPORT | JSON/CSV fidelity, all filtered records across pages, stable order, absent deleted rows, and an explicit failure instead of a truncated file. All applicable levels. |
| P-VERSION | A missing `X-API-Version` returns exactly HTTP 400 with the documented shape and performs no write. HTTP e2e. |

For every relevant artifact: author and commit the tests first, run them against a working harness, observe failure caused by the missing behavior rather than broken compilation or an unavailable database, implement, then observe green. Generated tests are not execution evidence. Fixtures need expected values derived from acceptance examples, not the implementation expression copied twice.

Additional required proofs, from decisions recorded above:

- `/health/live` returns 200 with no database available.
- `/health/ready` returns 200 with PostgreSQL reachable and 503 with it unreachable.
- Both health endpoints return 200 without `X-API-Version`.
- Import enforces 10 MiB, 10,000 records and 60 seconds, and an expired operation returns 410.
- CSV round trips cover the values tabulated in section 8.5.

Unsupported business rules return a task containing criterion IDs, context, affected files and tests, with pending status. A task's existence does not establish green.

## 13. Documentation and decision records

- OpenAPI describes operations, versions, errors, request/response schemas and examples. Arazzo remains a separate linked specification; there is no native OpenAPI workflow object and no assumed Swagger UI integration.
- Supported Arazzo workflows translate into functional and e2e tests with stable operation and step IDs. No universal workflow transpiler is promised.
- ADRs record actual technical decisions per layer, distinguish evaluated alternatives from supported combinations, and never invent scale or compliance rationale.
- The README is created when absent; otherwise propose scoped updates without replacement.

**AGREED ADR identifiers** separate the decisions of the tool from the decisions of the code it generates:

| Namespace | Scope |
| --- | --- |
| `core.XXX` | Development and operation of the MCP itself. |
| `stack.common.XXX` | Generated-code conventions independent of a stack. |
| `stack.nestjs-prisma-postgresql.XXX` | Specifics of the initial profile. |

Counters are independent per namespace, start at `001`, and never renumber; a changed decision keeps its identifier and links its successor. `docs/adr/README.md` indexes identifier, title, status and relations. A shared namespace does not imply that other stacks are implemented.

**AGREED issue cadence:** each ADR is introduced in the first issue where its decision has documentary meaning, following introduce-then-delta. That issue carries an ADR section with identifier, title, action, relationship to the issue and the acceptance criterion that the record ships in the same pull request. Later issues reference or supersede the record instead of duplicating or renumbering it. There is no end-of-project documentation issue.

## 14. Git compatibility

Verified against the published artifact, not by executing it. `plop-actions-git@0.2.2` (published 2026-12-05) was downloaded from npm and its tarball digest matched the registry integrity `sha512-ox0p4kUtIxfpZWogMVuOa6vVyfb3R15KRHi8lJ7vZhjBnZjULIWU4PKCWkL/XSGF6y2k6Jb7gVo1Gp94QjGIWg==`; the API and behavior below were read from that immutable artifact.

Six actions are registered: `init`, `remote`, `worktree`, `commit`, `commit-and-push` and `push`.

- **Deferred push exists.** `commit` stages selected paths (`files`) or the whole working tree (`all`) and commits without ever pushing.
- **No force push is possible.** The only publication invocation is a single-refspec `git push <remote> refs/heads/<branch>:<mergeRef>`; the bundle contains no force flag of any kind.
- **A `files` commit is confined.** The commit carries a pathspec, so a path already staged in the index cannot enter it. The pack also refuses to run when the index holds staged paths outside `files`, naming them, instead of silently excluding them; `allowUnrelatedStaged: true` commits only the listed paths and leaves the rest staged. A merge in progress cannot take a pathspec, so there the pack either commits the index with nothing outside `files` staged or refuses with the reason.
- **Results are structured.** `commitStagedChanges` and `stageChangesAndCommit` return a `CommitResult` naming whether a commit was created, its subject and the paths it contains. `pushActiveBranchToUpstream`, `pushCurrentBranch`, `PushResult` and `UpstreamPushOutcome` are exported, so a caller branches on the outcome instead of matching a message prefix.
- **A failed push can fail the run.** `failOnPushError` on `push` and `commit-and-push` turns the default warning into a thrown error carrying the same detail. A skipped push stays a skip in both modes, so the flag never disguises a missing upstream as a rejected push.
- **Pre-flight push diagnostics are precise.** Detached HEAD, a branch with no upstream, a branch tracking a local ref and a configured but missing remote each stop before the network call with their own message.
- `remote` records the remote and upstream without any network call and writes the URL verbatim, never substituting a default. `worktree` adds a sibling checkout and never moves, removes, forces or detaches the invoking one. `init` can seed a repository-local commit identity, so generation does not depend on machine-wide git configuration.
- **Registration shape matters and was broken once.** In 0.2.0 the CommonJS bundle exported the module namespace, so `require("plop-actions-git")` returned a non-function and `plop.load("plop-actions-git")` could not register the actions; 0.2.1 fixed the runtime shape and 0.2.2 fixed the CommonJS type declaration to `export =` the call signature. The defect is confirmed in the 0.2.0 artifact, not only in its changelog, and it is why the version is pinned rather than ranged.

**AGREED lifecycle:** separate commits for an implementation file's tests, implementation and documentation; multi-file tests get their own commit. One push may publish the set. A failed remote synchronization leaves the operation incomplete and resumable with files and commits preserved. No unrelated staged content, no default-branch publishing and no force push.

**AGREED adaptation with the published pack:**

- Pin `plop-actions-git@0.2.2` or later. Version 0.2.0 is unusable for registration through `plop.load` in a CommonJS context, and 0.2.1 ships a CommonJS declaration that does not describe its own runtime shape.
- Only `commit` and `push` are used. `commit-and-push` is prohibited in the generated flow, because it couples publication to the commit step and reintroduces the defect the split exists to avoid.
- The flow sets `failOnPushError: true` and keeps `allowUnrelatedStaged` at its default of refusing. The adapter no longer needs its own clean-index guard: the pack refuses the commit instead, which is the fail-closed behavior that guard was standing in for.
- A skipped push is still non-fatal by design, so the adapter treats it as a distinct incomplete outcome rather than as success.
- Each unit commit records the `CommitResult` paths as the evidence of what that commit contains, replacing a claim with an observed list.

Sources: [npm metadata](https://registry.npmjs.org/plop-actions-git), [published tarball](https://registry.npmjs.org/plop-actions-git/-/plop-actions-git-0.2.2.tgz), [repository](https://github.com/borjalofe/plop-actions-git). The integrity digest above pins the artifact that was read.

## 15. Reference mapping

The supplied frontend reference registers domain and role generators, collects resource and field metadata, derives template flags and orders `add`/`append` actions. Preserve that approach, not its Next.js paths, authentication assumptions or verb-specific POST endpoints. Its camelCase domain versus snake_case DTO split is reference evidence, not an agreed global API casing rule. `skipIfExists` is not proof of safe regeneration.

In `templates/domain/api.utils.hbs`, create and update mappings use truthiness conditions and can drop false, zero and empty strings. New templates must test presence, with regression fixtures for those values. No changes to the reference were authorized or made.

## 16. Endpoint transfer representation

Five of the seven CRUD operations can already be expressed as an endpoint document: create, retrieve, list, partial update and soft delete. `delete`, `import` and `export` cannot. The gap is not a policy choice, it is two frozen shapes that have no place to say what happens:

- **G1, no file origin.** `requestBinding.source` is `body | query | path`. An import endpoint receives uploaded bytes, and a `body` binding would let a contract claim a JSON body where the runtime reads a multipart or octet-stream upload. The frozen contract cannot distinguish the two, so a generator would have to guess.
- **G2, no file or transfer body.** `response.body` is `resource | collection | none`, and `feature.output` is `fields | resource | none`. None of them can name a file (export) or per-record transfer results (import). An endpoint document must therefore claim `none` and lie, or claim `fields` and misdescribe a non-resource structure.

These are additions to closed enums, so they are a contract-format change, not a clarification. The cost is the reason the ordering below is not the obvious one.

### 16.1 Decisions

**D1, a file is a request source.** `requestBinding.source` gains `file`, and a file binding carries `format: json | csv`, the purposes it accepts, and an upper byte bound that may only lower the global limit. Exactly one file binding is allowed per endpoint, it is exclusive of the request body, and `name` is the multipart field name. Rejected alternative: reusing `body` with a `contentType` field. It makes a REST JSON body and a binary upload indistinguishable in the frozen document, which forces every consumer to special-case the field it just added.

**D2, a transfer has its own output body.** `response.body` gains `file` for an export attachment, and `feature.output` gains `transfer-result` for the per-record outcome of an import. The second is the expensive half: `feature.output` is declared by all three document kinds, so the addition touches every one of them. A `file` body is never wrapped in the REST container or in a Siren document, which follows from section 7 already stating that file exports are not Siren collection documents.

**D3, the representation choice does not reach a transfer.** `representation: rest | siren` selects the JSON document envelope for resource and collection bodies. A file body and a transfer result carry neither envelope, so a Siren project still exports plain JSON and CSV, and its import action declares its own request media type, as section 7 already requires for Siren actions generally.

**D4, a file is transport and never a value type.** `valueType` stays `boolean | date | email | number | string | uuid`. A file is not a resource field, is not persisted as a column, and never appears in `feature.fields`. Value types describe values that are validated, defaulted, nullable and queryable; an uploaded payload has none of those properties, and adding it to the enum would make every field-shaped consumer handle a value that can never be stored. The consequence is explicit: import results need a shaped `transfer-result`, not a value type.

**D5, transfer routes are reserved and never paginated.** `POST /<resource>/import` and `GET /<resource>/export` belong to the CRUD generation unit, and its resume read belongs to the same unit. An endpoint document declaring one of those method and path pairs is a route collision, which section 4.2 already requires a checker to reject; the valid form is an endpoint that references the transfer unit rather than redefining it. No transfer route accepts `page`, `pageSize` or `sort`, because export covers every matching record and import reports per record.

**D6, `delete` becomes expressible.** A new pattern `resource-delete` joins the closed catalogue with these fixed guarantees: 204 with no body; a repeated delete of an already deleted resource is 404 and never a second 204; 409 while an active dependent exists under the `blocked` relation policy; soft delete only, with no `hardDelete` flag in any pattern, because section 6 rules out a physical delete path. The prerequisite is real: the 409 mapping is unknowable unless the resource document declares its relation policies, so an endpoint expressing delete must be bound to a CRUD document that does.

**D7, `import` needs its own transfer spec, not a pattern bullet.** The decisions that hold today:

- Two routes, one operation: the POST that accepts bytes and the read that reports or resumes by operation key. Resending bytes and polling a key are different verbs, and the retention rule in section 8.1 needs a readable state after the POST response is gone.
- `transfer-result` carries accepted and rejected counts with per-record index, key and `errorCode`, plus the operation state. It is not a resource, never enters the REST container and is never paginated.
- Purpose is bound, not defaulted: the file binding lists the purposes it accepts, and an unlisted one is 400, consistent with section 8.3 having no default.
- The digest is server-owned: SHA-256 over the raw uploaded bytes, before CSV or JSON parsing, is the operation identity. The contract records the algorithm so a client can predict the key, and the client never supplies the value.
- Concurrency identity is the operation key: a second concurrent POST with the same key is 409, and different bytes under the same key are rejected, never merged.
- No constant is relaxed. `acceptance: "partial"` and `resumable: true` stay fixed, so an endpoint-expressible transfer cannot declare all-or-nothing acceptance that nothing implements.
- Limits are inherited, never raised: 10 MiB, 10,000 records and 60 seconds apply unchanged, and the binding's own bound may only lower them.

**D8, `export` streams only after the file exists.** The `file` body declares its format, its media type and a filename template; `scope: "all-matching"` and purpose-driven projection stay as agreed in sections 8.2 and 8.3. The failure rule is ordering, not intention: nothing is written to the response until the file is materialized and its record count and size are known, and a `Content-Length` is always sent. A truncated transfer is then impossible rather than merely discouraged, and a chunked response without a length is refused.

### 16.2 Order and consequences

The order follows cost, not importance. D3 and D4 first, because they are clarifications that cost no format change. D6 next, because `resource-delete` is local and unblocks delete on its own. D1 and D2 after that, since together they change the frozen shape and require a contract-format bump to 1.2.0: documents written in 1.1.0 stay valid under 1.2.0, while a 1.2.0 document using `file` or `transfer-result` is rejected by a 1.1.0 reader, so the accepted constant must move with them. D7 last, as a transfer specification of its own rather than a pattern parameter.

Until D1 and D2 land, the rule of section 4.4 stands unchanged: `delete`, `import` and `export` are CRUD-only generation units, and no endpoint document may declare them.

**Recorded valid alternative:** keep all three CRUD-only permanently and route any divergent project through `implementation.strategy: "handoff"`. It costs no format change and no unreviewed schema surface, and it gives up endpoint-level fidelity for those three operations. Nothing here makes that choice wrong; it makes it narrower.

**PENDING after this section:** the exact field list of `transfer-result`, the media type and filename tables, and the parameter list of `resource-delete` beyond its guarantees. These are additive details inside the shapes decided above, not open direction.

## 17. Remaining specification work

- [x] Extend the machine-checkable schema to the `feature` and `endpoint` variants. Done in contract format 1.1.0; the relation, pattern-parameter and import-tracking gaps below stay closed there on purpose.
- [ ] Specify the relation schema: cardinality, ownership, keys, generated SQL.
- [ ] Finalize the closed parameter and guarantee list of every generation pattern. The delete pattern and the endpoint-expressible transfer representation are decided in section 16; what remains is the parameter list of `resource-delete` and the exact `transfer-result`, media type and filename shapes.
- [ ] Specify query grammar, per-type conversions, the import tracking API routes in their final form, the JSON file envelope and export concurrency semantics.
- [ ] Implement the shorthand resolver of section 4.4: the `crud` preset, the per-operation presets, a golden test proving a fixed shorthand input expands to a byte-identical document, and `--print` plus the generation report listing the resolved generation units. No preset name and no expansion identifier is stored. Per-operation presets gain real value only once the profiles carry route and naming conventions, so they land with the first profile rather than before it.
- [ ] Verify the dependency matrix by execution, not metadata.
- [ ] Verify registry name availability and trusted-publisher configuration.
- [ ] Verify the `commit` and `push` flow by execution against `plop-actions-git@0.2.2`: `failOnPushError: true` must fail the run on a rejected push, a skipped push must remain a distinct incomplete outcome, and the recorded `CommitResult` paths must match the unit the commit claims to contain. The two earlier limits are closed in the published artifact; what remains is that none of this has run.
- [ ] Implement runtime semantic validators and the full test-driven and functional checks; none has run.

Next: human review of this consolidated proposal, then completion of the remaining specification gaps before implementation planning. Section 16 fixes the direction of the endpoint transfer representation and leaves only additive details, so the next contract-format change to schedule is 1.2.0 with `file` and `transfer-result`, not a redesign. The shorthand decision adds no contract-format change: stored documents stay resolved, so the pending work is an authoring resolver and its golden test, not a schema migration. No issues, branches, commits, pushes, migrations, publications or generated application runs are performed by these artifacts.
