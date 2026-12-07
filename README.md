# @borjalofe/dev-mcp

A Model Context Protocol server that generates REST endpoints for NestJS projects.

## Status

**Nothing is published and the generator does not emit files yet.**

This repository contains the package manifest with the pinned dependency matrix, the
strict TypeScript configuration, the test harness, the CI gate, and the endpoint
contract loader: a document is checked against the published JSON Schema and then
against the rules the schema cannot express, and every violation is reported with a
JSON Pointer and one sentence. Nothing reads or writes a project yet. The `dev-mcp`
binary reports its version and its usage, and exits non-zero for every command it
does not implement. The plan for the generator is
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

## Continuous integration

Two jobs run for every pull request, and both are required status checks on `main`:

- `verify` - `npm ci`, the type check, the build and the test suite on the Node
  version from `.nvmrc`.
- `docs-guard` - the rule above, over the files the pull request actually changed.

## Layout

```text
src/index.ts             public entry point: the contract loader and its types
src/contract/            the schema, the structural gate and the semantic checks
src/cli.ts               the dev-mcp binary
src/docs-guard/          the documentation rule and its command line entry
test/unit/               unit tests
test/e2e/                end-to-end tests, empty until the first emitter
docs/proposals/          the generation contract, the v1 pack, their schemas and the validation evidence
docs/adr/                the decisions, namespaced by scope
docs/backlog/            the published backlog and its publication evidence
odd/tasks/               the session trace for each tracked work unit
```

## License

MIT, see [LICENSE](LICENSE).
