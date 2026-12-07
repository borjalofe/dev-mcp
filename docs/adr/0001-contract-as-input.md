# ADR core.001 - the endpoint contract is the input, not a template

- Status: accepted
- Date: 2026-12-06
- Work unit: issue 7

## Context

`dev-mcp` generates REST endpoints from an endpoint document. The document format
is published as `docs/proposals/v1-endpoint.schema.json`, a JSON Schema in draft
2020-12. The generator has to answer one question before it emits anything: is this
document one I can generate from?

The answer must come from the published format itself, not from a second opinion
about it.

## Decision

The JSON Schema file is the authority. The loader validates a document against that
exact file with a general draft 2020-12 validator (`ajv@8.20.0`, pinned) and reports
every violation at once, each with a JSON Pointer and one sentence.

The package ships a copy of the file at `src/contract/v1-endpoint.schema.json`, and
a test asserts it is byte-identical to the published proposal, so the copy cannot
drift without a red test.

Rules that JSON Schema cannot express - agreement between two parts of one document,
such as a path parameter having a binding, a response status agreeing with the error
it names, or an acceptance criterion id being unique - are checked in code, after
the structural gate, in `src/contract/semantics.ts`.

## Alternatives considered

- **Hand-written validator.** No dependency, but it re-implements draft 2020-12
  keyword by keyword: `$ref`, `$defs`, `oneOf`, `additionalProperties`, patterns,
  bounds. Every one of those is a place where the published format and the code
  disagree silently.
- **A TypeScript model as the source and generated JSON Schema.** Types would drive
  the format, but the format is already published and reviewed as a document.
  Reverse-engineering prose and examples into types inverts the authority.
- **Both a validator and a duplicated typed model in the loader.** Two sources of
  truth, two places to update, no test could tell which one was right.

## Consequences

- A new runtime dependency, pinned exactly. It is the only reason the package
  depends on a schema validator at all.
- The published proposal and the shipped schema must move together. The byte
  identity test makes that a build failure rather than a review note.
- The document types in `src/contract/document.ts` mirror the schema for the parts
  the generator reads. They are a convenience for callers, not the gate: the cast
  happens only after the structural gate accepted the document.
- Semantic checks stay in code and will grow with the patterns. Each one names the
  one location that has to change, which keeps the message actionable.
- The JSON file reaches `dist/` through the TypeScript build itself (a JSON import
  with a `type: "json"` attribute is emitted next to its module), so the package
  needs no copy step and the `files` whitelist still ships it.
