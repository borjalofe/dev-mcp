# ADR core.007 - MCP over stdio, with tool schemas that mirror the options

- Status: accepted
- Date: 2026-12-10
- Work unit: issue 15

## Context

The package describes itself as "a Model Context Protocol server that generates
REST endpoints for NestJS projects" and, until this work unit, was a command line
tool that generated them. The two operations - create a project, emit one endpoint
into it - are the whole product, so the protocol surface is small: two tools, one
of which takes a document path and two options.

MCP leaves three things to choose: the transport, the shape of a tool result, and
whether the schema restates the CLI's rules or shares them. Each choice has a
failure mode that only shows up when a client disagrees with a terminal.

## Decision

**Stdio, and no other transport.** `dev-mcp serve` runs the server on the
transport a client spawns: no port, no daemon, no listening socket. The user asked
for a local tool; a stdio server needs no configuration and inherits the working
directory it was started in, which is the directory `--dir` already means. An HTTP
transport, server-side state and remote deployment are out of scope for this work
unit, and none of them is needed to answer the acceptance question.

**A tool is the option set with names instead of dashes.** `init` takes `name`,
`dir` and `versionHeader`; `add_endpoint` takes `documentPath`, `dir` and `print`.
The mapping is mechanical and the test asserts it field by field: the required
argument stays required, the two defaults are read from the argument parser rather
than restated, and no option the CLI does not have appears in a schema.

**The rules are shared, not copied.** The name and header patterns come from
`src/init/args.ts`, exported for both the parser and the schema. A schema that
validates a name the CLI refuses, or refuses one it accepts, is a second answer to
the same question; sharing the constant is what makes "mirrors the CLI options"
checkable instead of aspirational.

**A result is the CLI's report as text, and a refusal is the same sentence marked
as an error.** A client that surfaces the message shows what a terminal user
reads. The CLI's `dev-mcp add endpoint: ` prefix stays on the CLI side: it is the
front end naming itself, and a tool result is already answering a caller that
knows which tool it called.

**The server is built by `createMcpServer`, and the transport is the caller's.**
`src/mcp/server.ts` returns a `McpServer` with both tools registered and imports
nothing that writes to a stream; `src/mcp/main.ts` connects it to
`StdioServerTransport`. That split is what lets the test connect the real server
to an in-memory pair through a real `Client` - `tools/list` and `tools/call`, not a
handler function called directly - and it keeps stdout available to the protocol
in the entry that owns it.

## Alternatives rejected

**Structured content beside the text.** A client could read the file list without
parsing the report. It also makes the result schema a third surface to keep in
step with the report, for a benefit no acceptance criterion asks for.

**One tool with a mode field** (`operation: "init" | "add-endpoint"`). It halves
the schema count and gives every client a field to get wrong; the two operations
share no arguments, so a client would always be reading a union it does not use.

**Write the report to stdout from a shared helper.** Simple, and fatal on stdio:
the protocol owns stdout, and one stray line corrupts the stream. Returning lines
keeps the entry free of output, which is why the server entry contains no printing.

**Reuse the CLI's `process.argv` parsing** by passing synthetic argv. It would
keep one parser, at the cost of building flag strings from tool arguments - a
translation layer whose failures look like parse failures.

## Consequences

`@modelcontextprotocol/sdk` and `zod` were already pinned dependencies, and
`zod` was already used for the contract schema, so no dependency was added.

The stdio entry is not exercised by the test suite: jest runs the SDK from
TypeScript but cannot spawn the built binary, and a test that did would assert
about a `dist/` that CI builds separately. The committed test drives the same
server over `InMemoryTransport` with a real client; the stdio path is verified by
hand against a built `dist/cli.js serve`, which is where the pipes live and where
nothing else does.

Adding a third operation means one tool registration beside the two, one function
in `src/core/operations.ts`, and one assertion in the parity test; the transport,
the entry and the CLI's dispatch do not change.
