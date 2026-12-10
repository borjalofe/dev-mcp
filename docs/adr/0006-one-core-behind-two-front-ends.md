# ADR core.006 - one core behind both front ends, and one report

- Status: accepted
- Date: 2026-12-10
- Work unit: issue 15

## Context

The package had one front end: `src/cli.ts` parsed argv, read the document,
called the generator and printed. Adding an MCP server makes it two, and the
second one is not a different program - the acceptance for this work unit is that
an MCP call answers exactly what the CLI answers for the same document.

Two front ends that each own a copy of the report drift. Not in the dramatic
cases: in the word `wrote` on one side and `written` on the other, in a trailing
newline, in one side prefixing the refusal with the command name and the other
not, in a failure arriving as an exit code everywhere except where a client reads
a message. Every one of those is a caller comparing two answers and finding them
different for a reason nobody decided.

There is a second, quieter cost: `src/cli.ts` read its own `package.json`, built
its own usage text and called `process.exit` from the branches. Nothing in it
could be exercised without a subprocess and a build, which is why no test had ever
run the CLI at all.

## Decision

**The operations move into `src/core/operations.ts`.** `initOperation` and
`addEndpointOperation` take the values a front end has already parsed and return
an outcome: the listing a successful operation produced, or an exit code and a
sentence for a refusal. They read the document themselves; a caller passes a path,
never bytes it decoded.

**The core owns the words.** Every outcome carries `lines`, and those lines are
the exact bytes the CLI writes - the list ends with an empty element, so joining
it yields one trailing newline and no front end adds punctuation to someone else's
sentence. The CLI writes them; the MCP tool result carries the same string. The
report cannot say `wrote` in one place and `written` in the other because there is
one place.

**The front end owns what only it has.** Argument parsing stays in
`src/{init,endpoint}/args.ts`, the usage block and the exit-code selection stay in
the CLI, and the tool schemas and their descriptions stay in the MCP server. A
core that knew about flags would have to know about tools.

**The exit code travels with the outcome.** `2` is a usage or an unreadable input
code and `1` a refusal; that split is part of the CLI's contract, so the core
returns it rather than each front end guessing from the message. The MCP server
ignores it and marks the result as an error.

**`main` becomes a function of `(argv, io)`.** `src/cli/main.ts` returns the exit
code instead of calling `process.exit`, and `src/cli.ts` is the binary that
forwards `process` and assigns `process.exitCode`. A test can now drive the real
CLI path with captured streams and compare it with a real MCP tool call.

## Alternatives rejected

**A second implementation for MCP.** The cheapest possible MCP server: call the
CLI's functions and format something reasonable. It would also be the fastest way
to ship a tool that reports a write the CLI refuses.

**Have the MCP server spawn the CLI** and return its stdout. Parity would be free
and exact. It would also make every tool call a process, put the exit code and the
stderr text through a shell boundary, and make the server's own failures
indistinguishable from the operation's.

**Move argument parsing into the core** so both front ends share it. The two
vocabularies are genuinely different - `--dir` is a flag, `dir` is a field with a
default the protocol applies - and the shared part, the validation of a name and a
header, is already exported as the two patterns both sides use.

**Return structured content from the tools as well as text.** It would let a client
read the file list without parsing the report. It also makes the schema a third
surface that has to stay in step with the report, and this work unit's acceptance
is about the two answers agreeing.

## Consequences

`src/cli.ts` is eleven lines of forwarding. The CLI's behavior is pinned twice: by
the tests of the operations it shares, and by a test that asserts the exact text
and exit code of the pre-refactor binary for the version, the usage, three
argument errors, an unreadable document and the full `init` listing.

`reasonOf` in the core duck-types the message instead of asking
`instanceof Error`: a `node:fs` error reaching code that runs in another realm is
not that realm's `Error`, and the sentence would gain an `Error: ` prefix the CLI
never printed. The test that found this runs the CLI inside jest's module realm,
which is exactly the situation the old code would have hit in a client's process.

One deliberate change to the CLI's output: the usage block now documents
`dev-mcp serve`. The differential against `5f3c1a6` shows that block and nothing
else - the trees for `init` plus the emitted endpoints are byte-identical across
56 files, and every exit code is unchanged.
