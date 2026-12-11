# @borjalofe/dev-mcp

A Model Context Protocol server that generates REST endpoints for NestJS projects.

## Status

**Nothing is published.** Two operations exist: `init` generates the project
skeleton, and `add endpoint` emits one endpoint into a project `init` created. All
four patterns have an emitter: `individual-query`, `collection-query`,
`field-update` and `resource-create`. Both operations are reachable two ways: as
`dev-mcp init` and `dev-mcp add endpoint` from a terminal, and as the `init` and
`add_endpoint` MCP tools over stdio from a client.

This repository contains the package manifest with the pinned dependency matrix, the
strict TypeScript configuration, the test harness, the CI gate, the endpoint
contract loader, and the `init` generator. A document is checked against the
published JSON Schema and then against the rules the schema cannot express, and
every violation is reported with a JSON Pointer and one sentence. `init` writes a
NestJS project with a version guard, a health surface, one error shape and a REST
container, and refuses any destination that is not empty. `add endpoint` reads one
endpoint document, writes its module slice and registers it. The plan for the
rest of the generator is
[`docs/proposals/v1-endpoint-pack.md`](docs/proposals/v1-endpoint-pack.md); the
generation contract it narrows is
[`docs/proposals/mvp-generation-contract.md`](docs/proposals/mvp-generation-contract.md).

The release workflow is in place and no tag has been created, so `0.1.0` is
available from a checkout and not from the registry. Creating that tag is a human
step; see [Releasing](#releasing).

Nothing here is a benchmarked guarantee: the numeric limits in the proposals are
chosen initial defaults.

## Requirements

- Node `22.23.5`, declared in the `engines` field and pinned in [`.nvmrc`](.nvmrc),
  which is the version CI and local development read. `nvm use` in the repository
  root selects it. The `engines` field on its own does not enforce the version:
  npm only warns when the running Node does not satisfy it, unless `engine-strict`
  is set, and this package does not set it.
- npm 10, which ships with that Node release.

## Development

```text
npm ci               # install from the lockfile, never from ranges
npm run typecheck    # tsc --noEmit over src/ and test/
npm run build        # emit dist/ with declarations
npm test             # jest, unit and e2e projects
```

`npm test` runs `--passWithNoTests`, so an empty project passes on purpose rather
than by accident. The e2e project stays empty until the first endpoint emitter
exists; the unit project already carries the documentation rule below.

## The documentation rule

A pull request that changes anything under `src/` must also change what describes
it: a path under `docs/` or `README.md`. When the change is invisible to a user,
a line of the pull request body starts with `no user-visible behavior`, optionally
followed on that same line by the justification; the declaration counts only at
the start of a line, so quoting or discussing the phrase does not satisfy the
rule. A leading `./` on a changed path is stripped before the path is classified.
The rule is implemented in [`src/docs-guard/rule.ts`](src/docs-guard/rule.ts), unit
tested in [`test/unit/docs-guard.test.ts`](test/unit/docs-guard.test.ts), and
enforced by the `docs-guard` job in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

Exit codes of `node dist/docs-guard/cli.js`: `0` the rule passed, `1` the rule
failed, `2` the invocation is unusable. An input it cannot read is a usage error,
not a rule failure: it prints one line naming the flag, the path and the reason,
and exits `2` instead of printing a stack trace.

The reason it is a rule and not a habit: documentation written at the end of a
project describes a state nobody remembers, and a review comment about missing
docs is easy to defer.

## The init command

```text
dev-mcp init --name product-api [--dir .] [--version-header X-API-Version]
```

`--dir` defaults to the working directory and `--version-header` to
`X-API-Version`. The destination must be empty, apart from `.git` metadata: a
destination that holds files, or an existing `package.json`, is refused with exit
`1` and nothing written. Usage errors exit `2`.

Generation is two-staged. The template set is rendered into a temporary directory
first and copied into place only after the destination passed pre-flight, so a
broken template surfaces before the destination is touched.

What the generated project is: ESM (`"type": "module"`), Node 22, NestJS with
`tsc` and jest and no bundler, and no ESLint or Prettier on purpose. Its quality
gate is `tsc --noEmit` plus tests, `npm test` runs a unit project and an e2e
project, and OpenAPI is served at `/docs` from the decorators at runtime. The
version guard requires `X-API-Version` on every route except the health endpoints,
and answers 400 with `UNSUPPORTED_API_VERSION` for a missing, malformed or
unsupported value. The generated `README.md` states in its first paragraph that
nothing persists.

The emitted tree is pinned file by file and byte by byte in
[`test/golden/init/`](test/golden/init): the test renders the template set and
compares, and it never regenerates the fixtures it compares against unless
`UPDATE_GOLDEN=1` is set explicitly. `templates/init/**` ships inside the package,
which is why `files` lists it, and the templates are resolved from
`import.meta.url` so the generator works from `dist/` and from any working
directory.

## The add endpoint command

```text
dev-mcp add endpoint <document.json> [--dir <path>] [--print]
```

The document goes through the same gate every command uses: the JSON Schema first,
then the rules the schema cannot express, and each violation is printed with its
pointer and one sentence. A refused document writes nothing. An unreadable path
exits `2`; a document that fails the gate exits `1`.

`--print` answers the question an author asks first, and answers it in the words
the run itself uses:

```text
$ dev-mcp add endpoint docs/proposals/examples/v1/get-product.endpoint.json --print
getProduct: 9 files to write, 2 patches, 0 files unchanged in ./product-api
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

The verbs are the run's three verbs, and the `+` lines are the lines the markers
would receive, so both outputs read side by side. It also refuses what a real run
refuses, because it makes the same decision: a directory `init` did not create, a
module this tool did not write, a file another endpoint already owns, a version the
project does not serve. It reports what is still missing rather than what the
document names, so running it twice answers the second time with `0 files to
write, 0 patches`.

For one endpoint on the `product` resource, whichever emitted pattern the document
names, the run creates nine files:

```text
src/products/domain/product.entity.ts
src/products/ports/product.repository.ts
src/products/adapters/in-memory-product.repository.ts
src/products/dto/get-product.dto.ts
src/products/use-cases/get-product.use-case.ts
src/products/get-product.controller.ts
src/products/get-product.errors.ts
src/products/products.module.ts
test/get-product.e2e-spec.ts
```

and fills in three regions of files the project already has:

| File | Entries |
| --- | --- |
| `src/products/products.module.ts` | the controller and the provider, or the file is created with them |
| `src/common/errors/error-status.ts` | the code-to-status pairs the document declares, skipping a code the map already holds |
| `src/app.module.ts` | the module import and its registration |

The order matters and is fixed: the endpoint's files first, then its module, then
the status map, then the application module. The application module carries the
entry that makes the route reachable, so it goes last; a failure before it leaves a
project that compiles and serves no new route, which the next run finishes.

File and class names follow the operation: one document is one route. The use case
keeps the name the document gives it, so two routes may bind the same domain
operation, and the second run reports that file as unchanged.

The pattern decides two of those nine files: the use case and the e2e test. The
entity, the port, the adapter and the module belong to the resource, and the errors
file belongs to the use case, so a second endpoint on the same resource renders the
resource files identically and finds them unchanged, while two routes that bind the
same use case share one errors file. The DTO and the controller are one template
each and read the pattern from the view: a `field-update` adds `@Patch` and `@Body`
and validates the body with the type the document declares, a read route validates
the text a path carries, and a `collection-query` reads `@Query` and answers a
container.

The query surface is the pattern's, not the document's. A collection accepts `page`,
`pageSize`, `q`, `sort` and one `filter.<field>` per field the resource declares,
all of them optional and all of them derived, so two documents for one resource
cannot disagree about what its collection route takes. The route declares no path
parameter and no 404, because a collection has no single record to miss, and a
document that declares either is refused by name. The bounds are refused rather
than clamped, and the search, filter, order and slice happen inside the adapter's
`page` method, so a database adapter replaces one method and the use case does not
change.

A create route takes `@Body` and no path parameter at all, because the record it
names does not exist yet. Its body is the writable projection of the resource -
every field the document does not mark `generated` or `readonly` - so a client can
not set its own identifier. The use case assigns the generated fields itself
(`uuid` and `string` take `randomUUID()`, `date` takes `new Date().toISOString()`),
and a generated type this build can not fill is refused by name instead of
invented. It answers 201 with the stored resource, which is Nest's default for
`POST`; the generated e2e asserts the status, so the default is pinned rather than
assumed.

The use case depends on a `Symbol` token, never on the adapter, so replacing the
in-memory repository with a database one is one provider line. The port carries
`save` beside `findBy<Identifier>` as soon as an update needs to write, and
`page(query: PageQuery)` as soon as a collection needs to search, filter, order and
slice, so the use case never reaches into the adapter either to change a record in
place or to walk the whole table. A create adds no method to it: the unique check
is `page` with a one-record filter, which is the same call a collection route makes
and therefore the same call a database adapter would have to implement once.
Requests are
validated in the DTO with Zod, because the generated `main.ts` deliberately wires
no validation pipe. [ADR `core.004`](docs/adr/0004-endpoint-emission.md) records the
rendering decision, the three regions, the template split by pattern and why the
module goes last.

Refusals, all of them before any write:

| Refusal | When |
| --- | --- |
| `not-a-project` | the directory has no `package.json`, `src/app.module.ts` or status map |
| `not-generated` | a file the run would patch carries no generated header |
| `markers-missing` | a region's markers are absent; the message names the exact ones |
| `file-conflict` | a file with a planned name exists and is not the file this document would produce |
| `unsupported-pattern` | the document asks for a pattern this build has no emitter for; the contract is a closed union of four and all four are emitted, so no valid document reaches it today |
| `unsupported-version` | the document's `supportedVersions` is not the one the project serves |
| `version-header-mismatch` | the project's version header is not the one the document declares |
| `module-not-found` | the module file the run would patch is gone |
| `template-failed` | a template did not render, so nothing was written |
| `unsupported-identifier`, `unsupported-binding`, `unsupported-output`, `unsupported-generated-field` | the document is valid and this emitter cannot express it yet |
| `path-identifier-mismatch`, `unbound-input`, `incomplete-create-body`, `missing-not-found-error`, `ambiguous-not-found-error`, `unexpected-not-found-error`, `missing-conflict-error`, `ambiguous-conflict-error`, `unexpected-conflict-error` | the document contradicts its own resource, inputs or errors |

The refusal names the reason instead of guessing, and none of them leaves a partial
write behind: created files are removed and patched files are restored.

## The MCP server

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
      "command": "npx",
      "args": ["@borjalofe/dev-mcp", "serve"]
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
a place to paste a whole contract. The two defaults are the parser's, not the
schema's - the name and header patterns and the default header come from the same
constants the CLI reads - so a call the schema accepts is a call the CLI would
accept. A test asserts that field by field.

A tool result is the report the CLI prints, as text: the same words, the same
order, the same paths. A refusal comes back as an error result carrying the same
sentence, so a client that surfaces the message shows what a terminal user would
read. `print: true` answers the plan `--print` answers and writes nothing.

The parity test runs both front ends against the same document - an MCP `Client`
over a linked transport on one side, the CLI's own `main` with captured streams on
the other - and compares the report and every byte of the two projects. The transport
the test links is the SDK's in-memory pair; `dev-mcp serve` connects the same
server to stdio, which is a pipe rather than a behavior.

Unlike a terminal command, a tool takes an absolute path more often than a relative
one: `dir` and `documentPath` resolve against the server's working directory, which
is the directory the client spawned it in.

## Adding an endpoint to an existing module

Every generated TypeScript file starts with this line:

```text
// Generated by dev-mcp: the generator only adds code between its own markers.
```

A generated TypeScript file without it was not written by this tool, and the
generator never edits it. That is the whole ownership rule: one string, checked
before anything is written. The emitted `package.json`, `tsconfig.json`,
`tsconfig.build.json`, `jest.config.js` and `README.md` carry no header, because
nothing patches them.

A generated module also carries marker pairs inside the lists that accept entries:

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
ordering, because nothing parses and reprints it.
[ADR `core.003`](docs/adr/0003-marker-based-module-patching.md) records why an AST
rewrite was rejected. `patchModule` and `patchModuleRegions` are exported and
covered by tests; `add endpoint` is the command that calls them.

Three refusals, each of them before any write, so a failed patch leaves the module
byte identical:

| Refusal | When |
| --- | --- |
| `module-not-found` | the module file does not exist |
| `not-generated` | the file has no generated header, so this tool did not write it |
| `markers-missing` | the region markers are absent, and the message names the exact ones expected |

A file that exists but cannot be read is not a refusal this tool owns: the
filesystem error surfaces unchanged, and nothing is written.

A second run of the same endpoint changes nothing: the incoming lines are matched
as one block inside the region, so the patch is not applied twice. Deleting a
marker, or the header line, is what breaks the next patch, and each refusal says
what to restore.

## Continuous integration

Two jobs are required status checks on `main`, and a third is advisory:

- `verify` - `npm ci`, the type check, the build and the test suite on the Node
  version from `.nvmrc`.
- `docs-guard` - the rule above, over the files the pull request actually changed.
- `generated-project` - generates a project into a temporary directory, installs
  it and runs its type check, its tests and its build. Advisory on purpose: it
  needs a network install and the generated project has no lockfile, so a registry
  hiccup must not be able to block every pull request.

A tag push runs the release workflow instead, described below.

## Releasing

Nothing publishes on a merge. A release is a tag, and creating that tag is a human
decision: no workflow in this repository can create one, and nothing treats a merge
to `main` as a version.

The first version cannot come from the workflow, and every version after it does.
The trusted publisher entry lives on the package's page on npmjs.com, and that page
exists only once the package does, so the first publish is the one a human performs
from a checkout. A release, in order:

1. Bump `version` in `package.json` and merge it like any other change. The tag is
   compared against that field, so the bump comes first.
2. Publish that first version by hand, from a checkout of the merged commit: `npm
   login` with 2FA, then `npm publish`. This is the only step that creates the
   package, and the reason the `@borjalofe` scope has to exist on npm for it; today
   `npm view @borjalofe/dev-mcp version` answers 404.
3. On npmjs.com, the package's trusted publisher entry names this repository, the
   workflow filename `release.yml`, and allows a direct publish. The entry is the
   only place the permission exists; for an entry created after 2026-09-03 npm
   allows staged publishing by default, and a direct `npm publish` fails with
   `ENEEDAUTH` until direct publishing is selected.
4. Every version after the first is released by tag: bump `version`, merge it, tag
   the merged commit as `v` plus that version, and push the tag. Never a local
   `npm publish` after the first version, and never a tag before the bump has
   landed.

The first version is not tagged. A tag for it would run a publish the registry
already has. No tag, no push and no publish happened in the work unit that added
this workflow.

The tag push runs [`.github/workflows/release.yml`](.github/workflows/release.yml):

- `verify` runs what a pull request runs - `npm ci`, the type check, the build and
  the test suite on the Node version from `.nvmrc` - and then checks the tag.
- `publish` asks for `id-token: write` and runs a plain `npm publish`. npm exchanges
  the workflow's identity for a credential that lasts one publish, so no
  `NPM_TOKEN` lives in this repository, no `.npmrc` is committed, and nothing is
  read from a secret: `actions/setup-node` with `registry-url` writes a runner-side
  `.npmrc` whose token placeholder is empty, and the OIDC exchange is what replaces
  it. Because the repository and the package are public, npm also generates the
  provenance attestation on its own; the publish does not pass `--provenance` for
  something it already gets. The job
  installs `npm@^11.5.1` first, which trusted publishing requires and which the
  Node 22 release does not ship.

The tag check is `node dist/release/cli.js <tag>` over
[`src/release/tag.ts`](src/release/tag.ts), and it refuses with one sentence:

```text
the tag "0.1.0" must start with v, as in v0.1.0
the tag "v0.2.0" does not match version 0.1.0 in package.json
```

Accepting only `v<version>` is what keeps the registry and the repository in
agreement: a version on npm always names a version some commit declares. The
workflow triggers on any `v*` tag, not a well-formed one, so a malformed tag fails
loudly instead of matching no filter and leaving the impression that something was
published. The reasoning is in
[`docs/adr/0008-release-on-a-tag-with-trusted-publishing.md`](docs/adr/0008-release-on-a-tag-with-trusted-publishing.md).

## Layout

```text
src/index.ts             public entry point: the contract loader, the operations, the MCP server and their types
src/contract/            the schema, the structural gate and the semantic checks
src/core/                the two operations and the report they answer with, shared by both front ends
src/init/                the init arguments, the emitted path list and the generator
src/endpoint/            the endpoint arguments, the view model, the file plan and the emitter
src/module/              the generated header, the marker regions and the marker patch
src/cli/                 the terminal front end: argv in, text and an exit code out
src/cli.ts               the dev-mcp binary, which forwards process to the front end
src/mcp/                 the two operations as MCP tools, and the stdio entry that serves them
src/release/             the rule that binds a release tag to the version in the manifest
src/docs-guard/          the documentation rule and its command line entry
templates/init/          the Handlebars template set init renders, shipped in the package
templates/endpoint/      the templates one endpoint renders, shipped in the package
test/unit/               unit tests
test/golden/init/        the emitted tree, byte for byte
docs/proposals/          the generation contract, the v1 pack, their schemas and the validation evidence
docs/adr/                the decisions, namespaced by scope
docs/backlog/            the published backlog and its publication evidence
odd/tasks/               the session trace for each tracked work unit
```

## License

MIT, see [LICENSE](LICENSE).
