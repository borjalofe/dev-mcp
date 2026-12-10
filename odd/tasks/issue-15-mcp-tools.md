# Issue 15 - the two operations as MCP tools

Branch `issue/15-mcp-tools`, one pull request closing #15. Base: `5f3c1a6`.

## Specs

S1. "One core module used by both the CLI and an MCP server over the local stdio
transport, with tool schemas mirroring the CLI options." (Scope)

S2. "Any HTTP transport, any server-side state, any remote deployment." (Not in scope)

S3. "An MCP client call produces the same result as the CLI, proven by a test that
runs both against the same document." (Acceptance)

S4. "The test output, plus the tool schema compared field by field with the CLI
options." (Evidence)

S5. "Parent concern: E4. One branch, one pull request, one Conventional Commit work
unit." (Trace)

## Tasks

| Id | What | Spec | Route | Commit |
| --- | --- | --- | --- | --- |
| T1 | Extract the two operations into one core module; the CLI becomes a front end over it | S1 | inline | one work unit |
| T2 | MCP server with the two tools, schemas mirroring the CLI options, over stdio, reached by `dev-mcp serve` | S1 | inline | one work unit |
| T3 | Test: the same document through an MCP client and through the CLI gives the same lines and the same tree, refusals included | S3 | inline | one work unit |
| T4 | Compare each tool schema with the CLI option it mirrors, field by field | S4 | inline | one work unit |
| T5 | Pin the CLI's output measured on `5f3c1a6` so the refactor is provably behavior-preserving | S3 | inline | one work unit |
| T6 | Documentation: README MCP section, ADR core.006, usage text, public exports | S1 | inline | one work unit |
| T7 | Checks: `tsc --noEmit`, full suite, differential against `5f3c1a6`, docs guard | S3/S4 | inline | one work unit |

## Log

L1. Issue #15, verbatim:

> ## Scope
> One core module used by both the CLI and an MCP server over the local stdio
> transport, with tool schemas mirroring the CLI options.
>
> ## Not in scope
> Any HTTP transport, any server-side state, any remote deployment.
>
> ## Acceptance
> An MCP client call produces the same result as the CLI, proven by a test that runs
> both against the same document.
>
> ## Evidence
> The test output, plus the tool schema compared field by field with the CLI options.
>
> ## Trace
> Parent concern: E4. One branch, one pull request, one Conventional Commit work
> unit.

L2. The core owns the report, not only the work: `initOperation` and
`addEndpointOperation` return the exact lines the CLI writes, so a tool result and a
terminal report cannot disagree about a verb, a trailing newline or a refusal
sentence. The rules are shared the same way - `PACKAGE_NAME` and `HEADER_NAME` are
exported from `src/init/args.ts` and read by both the parser and the tool schema,
and the two defaults are asserted against `parseInitArgs` / `parseAddEndpointArgs`
rather than restated in the test. ADR core.006 and core.007.

L3. `src/cli/main.ts` is `main(argv, io): Promise<number>`; `src/cli.ts` is eleven
lines forwarding `process` and assigning `process.exitCode`. That is what makes the
parity test able to drive the real CLI path with captured streams instead of a
subprocess and a `dist/`, and it is the first test in this repository that runs the
CLI at all.

L4. One deliberate change to the CLI's output: the usage block now documents
`dev-mcp serve`. Differential against `5f3c1a6` (a detached worktree with the current
`node_modules` linked in, `dist/` built there): 13 cases, all exit codes equal, the
`init` + endpoint trees byte-identical across 56 files, and the only differing bytes
are the two added usage blocks. Everything else is path-identical after normalizing
the sandbox root.

L5. The parity test found a real defect in the first draft: `reasonOf` used
`instanceof Error`, which is false for a `node:fs` error reaching code in another
realm (jest's module realm here, a client's process in general), and the message
came out with an `Error: ` prefix the CLI never printed. It duck-types `message`
now.

L6. The MCP transport in the test is the SDK's `InMemoryTransport` linked pair with a
real `Client` and `tools/call`, because jest cannot spawn the built binary. The stdio
path was verified by hand against `dist/cli.js serve`: `tools/list` on both schemas,
`init` into a scratch directory (21 files), `add_endpoint` (9 written, 2 patched),
and a refusal arriving as `isError: true` with the CLI's sentence.

L7. Slice boundary: 1005 authored changed lines in one commit on
`issue/15-mcp-tools`. Not split, because S5 asks for one branch, one pull request and
one work unit, and because the acceptance - an MCP call answering what the CLI
answers - needs both front ends in the same review: a PR with only the extraction
ships a refactor with no consumer, and a PR with only the server ships a server whose
parity is asserted against code the reviewer cannot see. The two decisions are
recorded separately (ADR core.006 and core.007) so each can be reviewed on its own.
