# @borjalofe/dev-mcp

A Model Context Protocol server that generates REST endpoints for NestJS projects.

## Status

**Nothing is published.** `dev-mcp init` generates the project template set; `dev-mcp add endpoint` does not emit anything yet.

This repository contains the package manifest with the pinned dependency matrix, the
strict TypeScript configuration, the test harness, the CI gate, the endpoint
contract loader, and the `init` generator. A document is checked against the
published JSON Schema and then against the rules the schema cannot express, and
every violation is reported with a JSON Pointer and one sentence. `init` writes a
NestJS project with a version guard, a health surface, one error shape and a REST
container, and refuses any destination that is not empty. `dev-mcp add endpoint`
still exits non-zero with its usage. The plan for the rest of the generator is
[`docs/proposals/v1-endpoint-pack.md`](docs/proposals/v1-endpoint-pack.md); the
generation contract it narrows is
[`docs/proposals/mvp-generation-contract.md`](docs/proposals/mvp-generation-contract.md).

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

The patcher inserts a provider or a controller immediately before the end marker
of the matching region, indented to match it, and touches nothing else. The rest of
the file keeps its formatting, its comments and its ordering, because nothing
parses and reprints it. [ADR `core.003`](docs/adr/0003-marker-based-module-patching.md)
records why an AST rewrite was rejected. `patchModule` is exported and covered by
tests; the `add endpoint` command that calls it arrives with the pattern emitters
in the next work units, and until then `dev-mcp` exposes `init` alone.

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

## Layout

```text
src/index.ts             public entry point: the contract loader, the init generator and their types
src/contract/            the schema, the structural gate and the semantic checks
src/init/                the init arguments, the emitted path list and the generator
src/module/              the generated header, the marker regions and the marker patch
src/cli.ts               the dev-mcp binary
src/docs-guard/          the documentation rule and its command line entry
templates/init/          the Handlebars template set init renders, shipped in the package
test/unit/               unit tests
test/golden/init/        the emitted tree, byte for byte
docs/proposals/          the generation contract, the v1 pack, their schemas and the validation evidence
docs/adr/                the decisions, namespaced by scope
docs/backlog/            the published backlog and its publication evidence
odd/tasks/               the session trace for each tracked work unit
```

## License

MIT, see [LICENSE](LICENSE).
