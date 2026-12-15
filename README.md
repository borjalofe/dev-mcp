# @borjalofe/dev-mcp

`dev-mcp` generates NestJS REST endpoints from a JSON endpoint document. It runs as
a terminal command (`dev-mcp init`, `dev-mcp add endpoint`) and as a Model Context
Protocol server (`dev-mcp serve`) over stdio. Both front ends answer with the same
report, and a test compares them byte for byte.

The package is on npm. Its first version was published by hand from a checkout,
because the trusted publisher entry lives on the package page and that page exists
only once the package does; from the first tag on, `release.yml` publishes, with a
credential the registry issues for one publish. Every output below was produced by
this checkout.

## Problem

A NestJS endpoint is nine files and three edits. The emitter writes the entity, the
port, the in-memory adapter, the DTO, the use case, the controller, the errors
file, the module and the e2e test, then adds entries to the module, the
code-to-status map and `src/app.module.ts` ([ADR core.004](docs/adr/0004-endpoint-emission.md)).
Written by hand per route, that is nine files whose diff against the previous route
is a name and a few fields, and the review pays for it every time.

A generator that copies a template directory moves that cost instead of removing
it: it still cannot answer "can this input be served", so the question is settled
during review, after the files exist. This project makes the published endpoint
format the input and the authority
([ADR core.001](docs/adr/0001-contract-as-input.md)). A document passes the JSON
Schema gate in `src/contract`, then the semantic rules the schema cannot express,
and only then does a byte of the target project change. Each violation is a JSON
Pointer and one sentence, reported before any write.

Two parties use it:

- The NestJS team that owns the API. It runs `init` once and `add endpoint` per
  route, and keeps the generated project. Ownership is one header line: a file
  without it is never edited.
- An MCP client. An agent that has to create a project or add a route calls the
  same two operations as tools over a transport the client spawns.

## Scope (includes / excludes)

Included:

- `init` writes a 21-file NestJS project into an empty directory.
- `add endpoint` writes the nine files of one route and fills up to three marker
  regions in files the project already owns. It refuses instead of overwriting.
- `add endpoint --print` applies the same refusals and prints the plan the run
  would carry out. It writes nothing.
- `serve` offers `init` and `add_endpoint` as MCP tools over stdio. No port, no
  state, no listening socket.
- Four patterns, all emitted: `individual-query`, `collection-query`,
  `field-update` and `resource-create`.
- Two gates before an endpoint is generated: the draft 2020-12 JSON Schema at
  [`docs/proposals/v1-endpoint.schema.json`](docs/proposals/v1-endpoint.schema.json),
  copied byte for byte into
  [`src/contract/v1-endpoint.schema.json`](src/contract/v1-endpoint.schema.json)
  with a test that asserts the identity, and the code checks in
  [`src/contract/semantics.ts`](src/contract/semantics.ts).

Excluded, from the scope decision in
[`docs/proposals/v1-endpoint-pack.md`](docs/proposals/v1-endpoint-pack.md):

- CRUD resource generation, relations, soft delete and restore, a Siren
  representation, import and export, and any query grammar beyond the four
  patterns.
- Prisma, PostgreSQL, migrations, Docker Compose, authentication, authorization,
  multitenancy, background jobs and git actions.
- `DELETE`. Soft delete is a resource invariant, and a v1 endpoint has no resource
  lifecycle to inherit.
- Persistence. The in-memory adapter is the only adapter the emitter writes, and
  the generated README says so in its first paragraph.
- An HTTP transport for MCP, structured tool content, and a static OpenAPI file.
  OpenAPI is served at `/docs` from the decorators at run time.

## Architecture

```mermaid
flowchart LR
  CLI["src/cli<br/>argv, usage, exit code"] --> core["src/core/operations.ts<br/>the two operations<br/>and their report"]
  MCP["src/mcp<br/>init and add_endpoint<br/>over stdio"] --> core
  core --> contract["src/contract<br/>JSON Schema gate,<br/>then semantic rules"]
  contract --> endpoint["src/endpoint<br/>view, plan,<br/>Handlebars render"]
  endpoint --> module["src/module<br/>marker regions<br/>and patch"]
  module --> project["generated<br/>NestJS project"]
  core --> init["src/init<br/>21-file template set"]
  init --> project
```

The path of one `add endpoint` call:

1. A front end parses its options and passes a document path to the core. The core
   reads the file; a caller never hands it decoded bytes.
2. `src/contract` validates the document against the published schema and reports
   every violation at once.
3. `src/contract/semantics.ts` checks what the schema cannot express: a path
   parameter has a binding, a response status agrees with the error it names, a
   collection declares no 404, a create names exactly one conflict. Each rule
   names the one location that has to change.
4. `prepareEndpoint` renders every planned file into memory with Handlebars
   (`noEscape: true`), compares each one with the disk, and computes the pending
   edits for each region. The result is an `EndpointPlan`.
5. The run applies the plan: the endpoint's files, then its module, then the
   code-to-status map, then `src/app.module.ts`. The application module goes last
   because it is the entry that makes the route reachable; a failure before it
   leaves a project that compiles and serves no new route, which the next run
   finishes.
6. `--print` formats the same plan instead of applying it. There is no path from a
   document to a write that skips `prepareEndpoint`, so a refusal or a skip cannot
   exist in one consumer and not the other.

Where the code lives:

```text
src/index.ts             public exports: the contract loader, the operations, the MCP server, their types
src/contract/            the schema copy, the structural gate, the semantic checks, the violation shape
src/core/operations.ts   the two operations and the report both front ends print
src/init/                the init arguments, the emitted path list, the generator
src/endpoint/            the endpoint arguments, the view, the plan, prepare and apply, the print formatter
src/module/              the generated header, the five marker regions and the patch
src/cli/                 the terminal front end; src/cli.ts is the binary that forwards process
src/mcp/                 the two tools as MCP tools, and the stdio entry that serves them
src/release/             the rule that binds a release tag to the manifest version
src/docs-guard/          the documentation rule and its command line entry
templates/init/          the Handlebars set init renders, shipped in the package
templates/endpoint/      shared/, one DTO, one controller, one directory per pattern
test/unit/               unit tests
test/golden/init/        the emitted tree, byte for byte
docs/proposals/          the generation contract, the v1 pack, their schemas and the validation evidence
docs/adr/                the eight decisions
docs/backlog/            the published backlog and its publication evidence
odd/tasks/               the session trace for each tracked work unit
```

## How to run it

### Prerequisites

- Node `22.23.5`, pinned in [`.nvmrc`](.nvmrc); `nvm use` in the repository root
  selects it. `engines` declares `>=22.23.5 <23`, and npm only warns when the
  running Node does not satisfy it, unless `engine-strict` is set. This package
  does not set it: the checks below ran on Node 22.23.2.
- npm 10, which ships with that Node release.

### From a clean clone

```text
npm ci               # install from the lockfile, never from ranges
npm run typecheck    # tsc --noEmit over src/ and test/
npm run build        # emit dist/ with declarations
npm test             # jest, unit and e2e projects
```

`npm test` wraps the ESM invocation (`node --experimental-vm-modules
node_modules/jest/bin/jest.js`) and passes `--passWithNoTests`, so an empty project
passes on purpose rather than by accident. On this checkout it reports 15 suites
and 186 tests, exit `0`.

### A worked example

From the repository root, with `dist/` built:

```text
$ node dist/cli.js init --name product-api --dir /tmp/product-api
created 21 files in /tmp/product-api
  README.md
  jest.config.js
  package.json
  ...
  tsconfig.build.json
  tsconfig.json

Next: npm install, then npm run typecheck and npm test.

$ node dist/cli.js add endpoint docs/proposals/examples/v1/list-products.endpoint.json --dir /tmp/product-api
wrote 9 files, patched 1, unchanged 0 in /tmp/product-api
  written src/products/adapters/in-memory-product.repository.ts
  written src/products/domain/product.entity.ts
  written src/products/dto/list-products.dto.ts
  written src/products/list-products.controller.ts
  written src/products/list-products.errors.ts
  written src/products/ports/product.repository.ts
  written src/products/products.module.ts
  written src/products/use-cases/list-products.use-case.ts
  written test/list-products.e2e-spec.ts
  patched src/app.module.ts

Next: npm run typecheck and npm test.
```

Both exit `0`. The first command creates 21 files, the second writes 9 and patches
`src/app.module.ts`; the status map needed no entry because `VALIDATION_FAILED` is
already in it. See [Releasing](#releasing) for the state of the registry.

The generated project's own check is `npm install`, `npm run typecheck`,
`npm test`, `npm run build` in `/tmp/product-api`. That is what the
`generated-project` CI job runs. The suite boots Nest with the in-memory adapter,
so it needs no database, Docker or network at run time.

The endpoint document is self-contained: the `resource` and the `useCase` are
inline. The v1 examples under
[`docs/proposals/examples/v1/`](docs/proposals/examples/v1) are the inputs.
[`docs/proposals/examples/product.contract.json`](docs/proposals/examples/product.contract.json)
is a different format (`schemaVersion` `1.1.0`, `kind` `crud`) and the v1 gate
refuses it with exit `1`, among other violations
`/schemaVersion: must be equal to constant: 0.1.0`. Its resource block is
illustrative; the v1 document repeats what it needs.

### The three commands

```text
dev-mcp init --name <project> [--dir <path>] [--version-header <header>]
dev-mcp add endpoint <document.json> [--dir <path>] [--print]
dev-mcp serve
```

From a checkout the binary is `node dist/cli.js`; once installed it is `dev-mcp`.
`dev-mcp --version` and `dev-mcp -v` print the package name and version.

`init` defaults `--dir` to the working directory and `--version-header` to
`X-API-Version`. The destination must be empty apart from `.git` metadata: a
directory holding files, or an existing `package.json`, is refused with exit `1`
and nothing written. Usage errors exit `2`. The template set renders into a
temporary directory and is copied into place only after the destination passed
pre-flight, so a broken template surfaces before the destination is touched. The
emitted tree is pinned file by file and byte by byte in
[`test/golden/init/`](test/golden/init); the test never regenerates the fixtures it
compares against unless `UPDATE_GOLDEN=1` is set explicitly. `templates/init/**`
and `templates/endpoint/**` ship inside the package, which is why `files` lists
`templates`, and they are resolved from `import.meta.url`, so the generator works
from `dist/` and from any working directory.

What `init` produces: ESM (`"type": "module"`), NestJS with `tsc` and jest and no
bundler, and no ESLint or Prettier on purpose. Its quality gate is `tsc --noEmit`
plus tests. OpenAPI is served at `/docs` from the decorators. The version guard
requires `X-API-Version` on every route except the health endpoints and answers
400 `UNSUPPORTED_API_VERSION` for a missing, malformed or unsupported value. The
generated `README.md` states in its first paragraph that nothing persists.

The emitted tree is also linted by the test suite against the published Biome
plugin rule sets from `biome-quality` 1.0.0 and `biome-security` 1.0.0, with the
parser flag that accepts NestJS parameter decorators. The generated project
itself still ships with no linter: the check belongs to this repository, not to
what it emits.

`add endpoint` defaults `--dir` to the working directory. An unreadable path exits
`2`; a document that fails the gate exits `1`. A refused document writes nothing.

### What one endpoint becomes

For the `list-products` document, nine files. The names follow the operation, so
`get-product.endpoint.json` produces `get-product.*` and `getProduct` in the
controller.

```text
src/products/domain/product.entity.ts
src/products/ports/product.repository.ts
src/products/adapters/in-memory-product.repository.ts
src/products/dto/<operation>.dto.ts
src/products/use-cases/<use-case>.use-case.ts
src/products/<operation>.controller.ts
src/products/<use-case>.errors.ts
src/products/products.module.ts
test/<operation>.e2e-spec.ts
```

and up to three regions in files the project already owns:

| File | Entries |
| --- | --- |
| `src/products/products.module.ts` | the controller and the provider, or the file is created with them |
| `src/common/errors/error-status.ts` | the code-to-status pairs the document declares, skipping a code the map already holds |
| `src/app.module.ts` | the module import and its registration |

Five of the nine files do not depend on the pattern: the entity, the port, the
adapter and the module belong to the resource, and the errors file belongs to the
use case. The pattern chooses the use case and the e2e test from its own template
directory, and the DTO and the controller branch on it. So a second endpoint on the
same resource renders the resource files identically and finds them unchanged, and
two routes that bind one use case share one errors file.

| Pattern | Route | What the pattern fixes |
| --- | --- | --- |
| `individual-query` | `GET /<plural>/:id` | one record from the path identifier; a 404 must be declared and must map to the not-found error |
| `collection-query` | `GET /<plural>` | the project container `{ items, pagination }`; `page`, `pageSize`, `q`, `sort` and `filter.<field>`; no path parameter and no 404, both refused by name |
| `field-update` | `PATCH /<plural>/:id` | `@Patch` with `@Param` and `@Body` parsed in one place; the body keeps the type the document declares; the port gains `save` |
| `resource-create` | `POST /<plural>` | `@Body` only; the writable projection of the resource; generated fields assigned in the use case; 201 with the stored resource |

The collection grammar belongs to the pattern, not the document: the page bounds
are `page` 1 or greater, default 1, and `pageSize` 1 to 100, default 25, and an
out-of-range value is refused rather than clamped. `sort` is an enum of
`<field>:asc` and `<field>:desc` built from the declared fields. Search, filter,
order and slice live in the adapter's one `page` method, so a database adapter
replaces that method and the use case does not change.

On a second project `init` has just created at `/tmp/product-print`, with no
endpoint added, `--print` answers the question an author asks first, with the
run's own words:

```text
$ node dist/cli.js add endpoint docs/proposals/examples/v1/get-product.endpoint.json --print --dir /tmp/product-print
getProduct: 9 files to write, 2 patches, 0 files unchanged in /tmp/product-print
  written src/products/adapters/in-memory-product.repository.ts
  written src/products/domain/product.entity.ts
  written src/products/dto/get-product.dto.ts
  written src/products/get-product.controller.ts
  written src/products/get-product.errors.ts
  written src/products/ports/product.repository.ts
  written src/products/products.module.ts
  written src/products/use-cases/get-product.use-case.ts
  written test/get-product.e2e-spec.ts
  patched src/common/errors/error-status.ts
    + PRODUCT_NOT_FOUND: 404,
  patched src/app.module.ts
    + import { ProductsModule } from "./products/products.module.js";
    + ProductsModule,
--print wrote nothing.
```

The three verbs are the run's three verbs, and the `+` lines are the lines the
markers would receive, so both outputs read side by side. It reports what is still
missing rather than what the document names: on a project that holds only this
endpoint, the second run of the same document reports
`wrote 0 files, patched 0, unchanged 10`, and `--print` reports
`0 files to write, 0 patches, 10 files unchanged`.

### What a run refuses

Every refusal happens before any write: created files are removed and patched files
are restored.

| Refusal | When |
| --- | --- |
| `not-a-project` | the directory has no `package.json`, `src/app.module.ts` or status map |
| `not-generated` | a file the run would patch carries no generated header |
| `markers-missing` | a region's markers are absent; the message names the exact ones |
| `file-conflict` | a file with a planned name exists and is not the file this document would produce |
| `unsupported-pattern` | the document asks for a pattern this build has no emitter for; all four are emitted, so no valid document reaches it today |
| `unsupported-version` | the document's `supportedVersions` is not the one the project serves |
| `version-header-mismatch` | the project's version header is not the one the document declares |
| `module-not-found` | the module file the run would patch is gone |
| `template-failed` | a template did not render, so nothing was written |
| `unsupported-identifier`, `unsupported-binding`, `unsupported-output`, `unsupported-generated-field` | the document is valid and this emitter cannot express it yet |
| `path-identifier-mismatch`, `unbound-input`, `incomplete-create-body`, `missing-not-found-error`, `ambiguous-not-found-error`, `unexpected-not-found-error`, `missing-conflict-error`, `ambiguous-conflict-error`, `unexpected-conflict-error` | the document contradicts its own resource, inputs or errors |

The same refusals arrive from `--print`, because it makes the same decision: a
directory `init` did not create, a module this tool did not write, a file another
endpoint already owns, a version the project does not serve.

### Marker regions and the ownership rule

Every generated TypeScript file starts with this line:

```text
// Generated by dev-mcp: the generator only adds code between its own markers.
```

A generated TypeScript file without it was not written by this tool, and the
generator never edits it. That is the whole ownership rule: one string, checked
before anything is written. The emitted `package.json`, `tsconfig.json`,
`tsconfig.build.json`, `jest.config.js` and `README.md` carry no header, because
no command patches them.

A generated module carries marker pairs inside the lists that accept entries:

```ts
providers: [
  // dev-mcp:providers:start
  // dev-mcp:providers:end
],
```

Five regions exist: `controllers`, `providers`, `module-imports`,
`module-registrations` and `error-status`, the last three inside
`src/app.module.ts` and the status map. The patcher inserts an entry immediately
before the end marker of the matching region, indented to match it, and touches
nothing else. The rest of the file keeps its formatting, its comments and its
ordering, because nothing parses and reprints it. A patch is written through a
sibling temporary file and a rename, so the target is either the old file or the
new one. A second run of the same endpoint changes nothing: the incoming lines are
matched as one block inside the region. Deleting a marker, or the header line, is
what breaks the next patch, and each refusal names what to restore.

### The MCP server

```text
dev-mcp serve
```

That is the whole configuration: the server speaks MCP over stdio to the client
that spawned it, holds no state and listens on no port. Register it the way the
client documents a stdio server, for example:

```json
{
  "mcpServers": {
    "dev-mcp": {
      "command": "node",
      "args": ["/absolute/path/to/dev-mcp/dist/cli.js", "serve"]
    }
  }
}
```

Two tools are offered, and they are the two commands with names instead of flags:

| Tool | Argument | CLI option | Default |
| --- | --- | --- | --- |
| `init` | `name` (required) | `--name` | none |
| | `dir` | `--dir` | `.` |
| | `versionHeader` | `--version-header` | `X-API-Version` |
| `add_endpoint` | `documentPath` (required) | the positional `<document.json>` | none |
| | `dir` | `--dir` | `.` |
| | `print` | `--print` | `false` |

A caller passes the path and the server reads the document: a tool argument is not
a place to paste a whole contract. The two defaults are the argument parser's, and
the name and header patterns come from the same constants the CLI reads, so a call
the schema accepts is a call the CLI would accept. A test asserts that field by
field. `dir` and `documentPath` resolve against the server's working directory,
which is the directory the client spawned it in, so a tool call takes an absolute
path more often than a terminal command does.

A tool result is the report the CLI prints, as text: the same words, the same
order, the same paths. A refusal comes back as an error result carrying the same
sentence. `print: true` answers the plan `--print` answers and writes nothing. The
parity test runs both front ends against the same document - an MCP `Client` over a
linked in-memory transport on one side, the CLI's own `main` with captured streams
on the other - and compares the report and every byte of the two projects.

### Releasing

A tag authorizes a release, and nothing else does. A merge to `main` never
publishes, and no workflow in this repository can create a tag. The registry holds
what the manual first publish put there and what tags publish after it; a tag push
is the only thing that runs the workflow's `publish` job.

A release, in order:

1. Bump `version` in `package.json` and merge it like any other change. The tag is
   compared against that field, so the bump comes first.
2. The first publish of a package cannot come from the workflow: the trusted
   publisher entry lives on the package's page on npmjs.com, and that page exists
   only once the package does. For this package it was done by hand, from a
   checkout of the merged commit, with `npm login` and 2FA. It is also the reason
   the `@borjalofe` scope has to exist on npm.
3. On npmjs.com, the package's trusted publisher entry names this repository, the
   workflow filename `release.yml`, and allows a direct publish. The entry is the
   only place the permission exists; for an entry created after 2026-09-03 npm
   allows staged publishing by default, and a direct `npm publish` fails with
   `ENEEDAUTH` until direct publishing is selected.
4. Every version after the first is released by tag: bump `version`, merge it, tag
   the merged commit as `v` plus that version, and push the tag. Never a local
   `npm publish` after the first version, and never a tag before the bump has
   landed.

The first version is not tagged: a tag for it would run a publish the registry
already has. So the next version's tag is the first exercise of
[`.github/workflows/release.yml`](.github/workflows/release.yml), and its
`publish` job is unproven until that happens.

The tag push runs two jobs. `verify` runs what a pull request runs - `npm ci`, the
type check, the build and the test suite on the Node version from `.nvmrc` - and
then checks the tag. `publish` asks for `id-token: write` and runs a plain
`npm publish`: npm exchanges the workflow's identity for a credential that lasts
one publish, so no `NPM_TOKEN` and no committed `.npmrc` exist here, and npm
generates the provenance attestation because the repository and the package are
public. The job installs `npm@^11.5.1` first, which trusted publishing requires and
which Node 22 does not ship. `publish` also installs, builds and checks the tag
again, and `prepublishOnly` runs the gates a third time: a tag can point at any
commit, so no earlier CI run is evidence about this ref.

The tag check is `node dist/release/cli.js <tag>` over
[`src/release/tag.ts`](src/release/tag.ts), and it refuses with one sentence, for
example:

```text
the tag "0.2.0" must start with v, as in v0.2.0
the tag "v0.3.0" does not match version 0.2.0 in package.json
```

Accepting only `v<version>` keeps the registry and the repository in agreement: a
version on npm always names a version some commit declares. The workflow triggers
on any `v*` tag, not a well-formed one, so a malformed tag fails loudly instead of
matching no filter and leaving the impression that something was published.

## Technical decisions

**The contract document is the input, and the published schema is the authority.**
[ADR core.001](docs/adr/0001-contract-as-input.md) chose the JSON Schema file over
three alternatives: a hand-written validator (re-implements draft 2020-12 keyword
by keyword, and every keyword is a place where the code and the format disagree
silently), a TypeScript model as the source with generated schema (the format is
already published and reviewed; reverse-engineering prose into types inverts the
authority), and a validator plus a duplicated typed model (two sources of truth
that no test could arbitrate). The cost is one pinned runtime dependency (`ajv`
8.20.0) and a shipped copy of the schema that a byte-identity test keeps honest.

**Generated modules are patched between markers, not rewritten through an AST.**
[ADR core.003](docs/adr/0003-marker-based-module-patching.md) rejected
`ts-morph`/the compiler API because an AST round trip reprints the whole file with
the printer's formatting: comments move, blank lines collapse, and the diff of
"add one provider" becomes a rewrite of a file nobody asked it to touch. It also
rejected a fixed anchor such as `providers: [` (matches the first occurrence,
including in a comment or a nested module), a search for the last `],` before
`})` (depends on formatting) and regex over the whole file. The cost is that the
marker set is a contract, and a module without markers is out of reach by design;
the refusal names the markers it needs.

**One core behind both front ends, and one report.**
[ADR core.006](docs/adr/0006-one-core-behind-two-front-ends.md) rejected a second
implementation for MCP (the fastest way to ship a tool that reports a write the CLI
refuses) and spawning the CLI from the server (a process per tool call, with the
exit code and stderr through a shell, and the server's failures indistinguishable
from the operation's). The core returns the exact lines, including the trailing
newline, so the report cannot say `wrote` on one side and `written` on the other.
The front ends keep what only they have: flags, usage text, exit-code selection,
tool schemas.

**MCP over stdio, with tool schemas that mirror the CLI options.**
[ADR core.007](docs/adr/0007-mcp-over-stdio.md) rejected an HTTP transport and
server-side state (a local tool needs no configuration, and the spawned server
inherits the working directory `--dir` already means), one tool with a
`mode` field (halves the schema count and gives every client a union it mostly
does not use), and structured content beside the text (a third surface to keep in
step with the report). The schemas restate the field list and import the name and
header patterns from `src/init/args.ts`, so the schema cannot accept a name the CLI
refuses.

**A tag is the only release authority.** [ADR
core.008](docs/adr/0008-release-on-a-tag-with-trusted-publishing.md) rejected
publishing on a merge (every landed pull request becomes a release, and the
registry version stops meaning a chosen state), a long-lived `NPM_TOKEN` (a secret
with publish rights to keep and rotate; the OIDC exchange removes it), a
`workflow_dispatch` (it takes a ref that is not a tag, so the tag/version invariant
has nothing to compare), and staged publishing (a stronger posture, at the cost of
a second manual step for a release that already follows a human tag; the entry can
be narrowed later without touching the workflow).

**A dry run is the run's own preparation, reported instead of applied.**
[ADR core.005](docs/adr/0005-print-dry-run.md) records a first `--print` that
rendered the template plan and never refused: a document the following run would
reject was reported as a successful plan. The repair rejected a separate dry-run
implementation (smallest diff, and the two drift, because the refusals, the
compare step and the pending-code filter would live twice) and reporting rendered
bytes or a unified diff (a plan review becomes a document review).
`prepareEndpoint` decides once; `--print` formats the plan and the run applies it.

## Trade-offs and limitations

- The four patterns are the entire emitter surface. `DELETE` is absent because
  soft delete is a resource invariant v1 does not have, and `unsupported-pattern`
  exists without a reachable case today.
- Nothing persists. The in-memory adapter is a swap point by design, but no
  database adapter exists in this repository.
- The numeric limits are chosen initial defaults, not benchmarks. `pageSize` 1 to
  100 with a default of 25 and `page` from 1 are not measured against anything,
  and no latency or throughput number exists here.
- `engines` only warns. A different Node runs the package unless the consumer sets
  `engine-strict`; the pinned version is a statement, not an enforcement.
- The stdio entry is not covered by the suite. jest drives the same server over an
  in-memory transport with a real client, and the pipe path is verified by hand
  against a built `dist/cli.js serve`, as ADR core.007 records.
- The first npm publish cannot be done by the workflow, because the trusted
  publisher entry needs the package to exist. That step is done: `0.1.1` is on the
  registry, published outside the workflow. `0.2.0` is the first version the workflow
  publishes itself, from a tag on the merge commit that was packed, so its tag and the
  published tarball agree file by file. `v0.1.1` stays the exception: it does not
  reproduce the published package, because the tag's manifest predates the dependency
  pins the registry tarball carries.
- A plan holds the rendered text of every planned file in memory (tens of KB)
  instead of streaming each file to disk.
- Tool results are text. A client that wants the file list without parsing the
  report has no structured alternative, which is deliberate and costs that
  convenience.

## Quality evidence

On this checkout:

| Command | Result |
| --- | --- |
| `npm run typecheck` | exit `0` |
| `npm run build` | exit `0` |
| `npm test` | 17 suites, 210 tests, exit `0` |

What the tests pin, and what each one protects:

- `test/unit/init-golden.test.ts` renders the template set and compares it with
  [`test/golden/init/`](test/golden/init) byte for byte. A template change that
  nobody reviewed fails here; the fixtures are regenerated only with
  `UPDATE_GOLDEN=1`.
- `test/unit/contract-structure.test.ts` asserts that the shipped schema copy is
  byte-identical to the published proposal, so the gate cannot drift from the
  format it claims to enforce.
- `test/unit/endpoint-emit.test.ts` pins the nine-file list, the escaped-quote
  gate, the three regions and the second run's `unchanged` set.
- `test/unit/module-patch.test.ts` pins the marker refusals and that a failed
  patch leaves the module byte identical.
- `test/unit/mcp-tools.test.ts` compares a real MCP client call with the CLI `main`
  over the same document, including every byte of the two generated projects.
- `test/unit/release-tag.test.ts` covers a mismatch, a missing `v`, a prerelease
  suffix and an empty tag; `release-workflow.test.ts` pins the trigger block and
  the publish command.
- `test/unit/security-workflow.test.ts` pins what the security review workflow runs
  on, that every action it uses is pinned to a commit, that it grants no write
  permission and holds no OIDC identity. Each refusal is its own case, so an edit
  that reintroduces one fails one test, not the whole file.
- `test/unit/docs-guard.test.ts` covers the documentation rule below.

CI, in [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

- `verify` is a required check: `npm ci`, the type check, the build and the test
  suite on the Node version from `.nvmrc`.
- `docs-guard` is a required check on pull requests: it applies the documentation
  rule to the files the pull request actually changed.
- `generated-project` is advisory: it generates a project into a temporary
  directory, adds five endpoints across the four patterns, then installs it and
  runs its type check, its tests and its build. It needs a network install and the
  generated project has no lockfile, so a registry hiccup must not be able to block
  every pull request.

The security review, in
[`.github/workflows/security-review.yml`](.github/workflows/security-review.yml):

- `audit` runs `npm ci` against the committed lockfile and `npm audit
  --audit-level=moderate` on every pull request, on every push to `main` and once a
  day. The daily run exists because a lockfile that was clean when it landed is not
  clean forever: an advisory published afterwards has to reach this repository without
  waiting for somebody to open a pull request. It gates at `moderate` because that is
  the severity the advisories in this tree were published under: `glob` and
  `minimatch` carried five of them across sixteen dependent packages, and `overrides`
  in `package.json` pins the patched lines so the tree scans clean instead of the job
  passing over findings it was never asked about. The decision, and the alternatives
  that were measured and rejected, are in
  [ADR 0009](docs/adr/0009-the-audit-gate-and-pinned-dependency-overrides.md).
- `dependency-review` runs only on pull requests, and fails on what the change adds
  rather than on what the lockfile already contains.
- Neither job is a required check, and neither holds publish authority. The workflow
  asks for `contents: read` and nothing else: no `id-token`, no token secret, and no
  trusted publisher entry on npmjs, because an entry is publish authority and the one
  entry that exists belongs to `release.yml`. Making either job required is a
  repository setting rather than a file, so it stays a human decision.

The documentation rule: a pull request that changes anything under `src/` must also
change a path under `docs/` or `README.md`. When the change is invisible to a user,
a line of the pull request body starts with `no user-visible behavior`, optionally
followed on that same line by the justification; the declaration counts only at the
start of a line. A leading `./` on a changed path is stripped before the path is
classified. The rule is in [`src/docs-guard/rule.ts`](src/docs-guard/rule.ts), and
`node dist/docs-guard/cli.js --files <changed-files.txt> [--body <pr-body.md>]`
exits `0` when it passed, `1` when it failed and `2` for an unusable invocation. An
input it cannot read is a usage error: one line naming the flag, the path and the
reason, exit `2`, no stack trace. The reason it is a rule and not a habit:
documentation written at the end of a project describes a state nobody remembers,
and a review comment about missing docs is easy to defer.

## Lessons learned

- A preview that can disagree with the action will. The first `--print` was a
  second implementation of the plan, and the defect was not one wrong line: it
  promised a plan the run then refused. Making the preview consume the run's own
  preparation removed the class of defect. Any tool that shows what it will do
  should ask the code that does it.
- A file a person may edit is not a file to reprint. The AST alternative was
  rejected on the readability of the diff, not on correctness, and that is the
  right order for a tool that edits code someone else owns: a correct change with
  an unreviewable diff is a change nobody can approve.
- Mirror the surface, share the rules. The MCP schemas restate the CLI options on
  purpose, and they import the name and header patterns instead of re-validating
  them. The duplication is the field list, which is visible; the rules have one
  home, which is what keeps two answers from diverging.
- Redundancy in a release is cheaper than trust. The publish job rebuilds instead
  of consuming the verify job's artifact, and `prepublishOnly` runs the gates
  again, because a tag can point at any commit: an earlier run is evidence about a
  different ref.
- A slice can exceed the guideline and still be one trace. The `collection-query`
  work unit delivered 1068 authored lines against the ~400-line guidance, in four
  commits that stayed green one by one, because the pattern, its templates and its
  tests describe one behavior
  ([`odd/tasks/issue-13-collection-query.md`](odd/tasks/issue-13-collection-query.md)).
  The boundary was recorded at delivery so the reviewer decides whether it should
  have been two pull requests; splitting the view from its templates from its tests
  would have landed a pull request whose refusal codes nothing exercises.

## Next steps

1. Cover the stdio path with a test that spawns the built `dist/cli.js serve` and
   completes an `initialize` plus `tools/call` exchange, so the one path ADR
   core.007 leaves to hand verification becomes a gate.
2. Fix the usage text and pin it. `src/cli/main.ts` still says "this build emits
   individual-query" while four pattern directories exist; derive that sentence
   from `templates/endpoint/` or assert it, so the help cannot lag the templates.
3. Tag the next version to exercise `release.yml` once. The first version came from
   the manual step and no tag has published anything, so the trusted publisher
   entry and the publish job have not run end to end.

## License

MIT, see [LICENSE](LICENSE).
