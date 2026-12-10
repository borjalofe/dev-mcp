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
| T1 | Extract the two operations into one core module; the CLI becomes a front end over it | S1 | inline | db81cea |
| T2 | MCP server with the two tools, schemas mirroring the CLI options, over stdio, reached by `dev-mcp serve` | S1 | inline | db81cea |
| T3 | Test: the same document through an MCP client and through the CLI gives the same lines and the same tree, refusals included | S3 | inline | db81cea |
| T4 | Compare each tool schema with the CLI option it mirrors, field by field | S4 | inline | db81cea, 7aabfca |
| T5 | Pin the CLI's output measured on `5f3c1a6` so the refactor is provably behavior-preserving | S3 | inline | db81cea, 7aabfca |
| T6 | Documentation: README MCP section, ADR core.006, ADR core.007, usage text, public exports | S1 | inline | e8aa83a |
| T7 | Checks: `tsc --noEmit`, full suite, differential against `5f3c1a6`, docs guard, independent verification | S3/S4 | inline | db81cea, 7aabfca |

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
`node_modules` linked in, `dist/` built there), 13 invocations: every exit code
equal, and the two projects byte-identical - 56 files across the `app` project (a
`init` plus two endpoint documents) and the `app2` project (`init` with
`--version-header X-Custom-Version`). Five outputs differ, each only by the added
usage block: `dev-mcp serve` on one line and the paragraph below it. The three cases
whose message names the sandbox root are identical after normalizing that root. The
independent verifier repeated the comparison with its own case set and its own
baseline build: 13 invocations, all exit codes equal, trees byte-identical, the same
five usage differences, each exactly +96 bytes, nothing else. The usage change is
pinned by an assertion in the CLI test, not only by this note.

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

L8. Independent verification (`gentle-ai-verify`, task `mxhjcioa-6-rkup`): S1-S5 met,
no blocker, no defect, two advisories.
- S1 met: one core imported by both front ends, stdio over the built `dist/cli.js`
  reproduced by hand with a real `StdioClientTransport`.
- S2 met: `src/mcp` imports nothing but `StdioServerTransport`; no HTTP, no state.
- S3 met: the parity suite uses a real SDK `Client` and the CLI's own `main`, and the
  verifier reproduced parity over real stdio against the built binary.
- S4 met with an advisory: the schema test asserted `versionHeader.pattern` but not
  `name.pattern`. Fixed here - both patterns are asserted against the exported ones.
  The verifier independently probed the live schema and saw the pattern present, so
  the gap was coverage, not behavior.
- S5 met locally (one branch, two Conventional Commits); PR existence was not
  verifiable offline, which is expected before the push.
Advisories carried and their outcome:
- (a) `name.pattern` not asserted -> fixed, and the usage change is now asserted too,
  so the one deliberate output delta is a pinned behavior instead of a note in this
  Log.
- (b) This Log claimed 56 byte-identical files without saying what they were; the
  verifier's smaller case set produced 30 per project and could not reproduce the
  number. L4 now names the two projects and the invocation set, so the claim can be
  reproduced.

L9. Native review verdict: **approved**. Lineage `review-4f20dd723dcd8ffe`, target
`sha256:648171507c9f0122afd4789fef6c27365a637f464b7ecab462f9b4da08fa640e`, frozen
tier `high` from the same escalation (item 3) that assess applied, 12 paths,
`5f3c1a6..7aabfca`, lenses risk, readability and reliability. Three reviewer runs
completed - `nan/glm5.3-flash` (risk, 11 000 ms, 10 640 output tokens),
`nan/qwen3.8-flash` (readability, 372 s, 47 150 output tokens) and
`nan/glm5.3-flash` (reliability, 326 s, 40 551 output tokens) - where the six
previous lineages on this repository ended in `reviewer-empty-output`. The
acknowledgement was executed once and the authority is burned; delivery follows
ordinary repository policy.

Eight advisory findings came with the approval. None of them opened a correction,
none reopens this review, and they are recorded here as later work rather than as
changes to this candidate:

- R2-001 (readability, WARNING, `src/core/operations.ts:38-40`): the operation
  outcome exposes structured listings beside the authoritative lines, but both front
  ends use only the lines and no test compares the listings, so they duplicate truth.
- R2-002 (readability, WARNING, `docs/adr/0007-mcp-over-stdio.md:31-32`): the ADR and
  README say the defaults come from the parser, yet the schema literalizes `"."` and
  `false` instead of sourcing them from a shared constant.
- R2-003 (readability, WARNING, `src/cli/main.ts:44`): the moved usage sentence says
  this build emits `individual-query` while the README says all four patterns have an
  emitter; the contradiction predates this slice.
- R2-004 (readability, SUGGESTION, `src/mcp/server.ts:57`): the schema's
  human-readable validation explanations are separate from the parser's sentences and
  the parity test checks patterns and defaults but not those messages.
- R3-init-refusal-uncovered (reliability, WARNING, `src/core/operations.ts:81-83`): no
  automated test reaches `initOperation`'s refusal branch or its CLI rendering, and the
  MCP-side init refusal is untested too.
- R3-serve-ignores-extra-args (reliability, SUGGESTION, `src/cli/main.ts:99-102`):
  `serve` neither parses nor refuses trailing arguments, so `dev-mcp serve --help`
  starts the server and waits on stdin.
- R3-stdio-entry-untested (reliability, WARNING, `src/mcp/main.ts:14-16`): the parity
  tests reach `createMcpServer` over the in-memory pair; nothing exercises
  `runStdioServer` or the `serve` branch, so a regression in the wiring would pass CI.
- R3-tool-args-silently-stripped (reliability, WARNING, `src/mcp/server.ts:52-66`): the
  SDK parses tool arguments with a non-strict object from the schema shape, so a
  misspelled field such as `verionHeader` is stripped and the tool proceeds with the
  default.

The two findings that describe a real gap rather than a wording risk are
`R3-init-refusal-uncovered` and `R3-tool-args-silently-stripped`; both want their own
candidate and their own review, not an extension of this one after its receipt stands.
