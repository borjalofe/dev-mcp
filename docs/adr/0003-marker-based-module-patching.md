# ADR core.003 - generated modules are patched by markers, not by an AST

- Status: accepted
- Date: 2026-12-07
- Work unit: issue 9

## Context

`add endpoint` has to register what it emits inside an existing NestJS module:
a provider in the `providers` list, a controller in the `controllers` list. That
file is not a file the generator owns at run time. It is a file a person may have
edited, reformatted, and commented, and the generator's second visit has to add
one entry without disturbing the rest of it.

Two mechanisms can find the insertion point: parse the file into an AST, mutate
it, and print it back; or look for a line the generator itself wrote earlier, and
insert next to that line.

## Decision

Marker-based insertion.

Generated modules carry two comment pairs inside the lists that accept entries:

```ts
providers: [
  // dev-mcp:providers:start
  // dev-mcp:providers:end
],
```

`insertBetweenMarkers` inserts immediately before the end marker, indented to
match it, and returns the missing markers by their exact text when the region
cannot be found. `patchModule` reads the file, refuses before writing anything if
the file lacks the generated header or the markers, and writes through a sibling
temporary file and a rename, so the target is either the old file or the new one.

Every generated TypeScript file starts with `GENERATED_HEADER`. A generated
TypeScript file without that line was not written by this tool and is never
edited, which is what turns "refuse to overwrite a file this tool did not
generate" into one string comparison. The emitted `package.json`, `tsconfig.json`,
`tsconfig.build.json`, `jest.config.js` and `README.md` carry no header, because no
command patches them.

Insertion is idempotent by block: the incoming lines are matched as one contiguous
sequence inside the region, so running the same endpoint twice writes nothing the
second time. Matching line by line would not work, because a provider entry reuses
`{`, `},` and `provide:` that the surrounding entries already contain.

## Alternatives rejected

- **AST rewrite (`ts-morph`, the TypeScript compiler API).** An AST round trip
  reprints the whole file using the printer's formatting decisions. Comments move,
  blank lines collapse, quote style changes, and the diff of "add one provider"
  becomes a rewrite of a file nobody asked it to touch. The change would be correct
  and the review would be impossible, which is the wrong trade for a tool that
  edits code the user owns.
- **Anchoring on a fixed string such as `providers: [`.** It matches the first
  occurrence anywhere in the file, including inside a comment or a nested module,
  and it says nothing about where the list ends.
- **Searching for the last `],` before `})`.** It depends on formatting, and it
  silently picks a different list as soon as one line moves.
- **Regex over the whole file.** Same failure as the fixed string, with the added
  risk of matching a partial identifier.

## Consequences

- The generated module file is a contract: removing a marker breaks the next
  `add endpoint` with a refusal that names the missing marker, which is a message a
  person can act on.
- Insertion is limited to two lists. Anything else, including the import block, is
  out of reach by design; an emitter that needs a new import region has to add a
  new marker pair and say so in an ADR.
- A module someone wrote by hand, with no markers, is never patched. The refusal
  names the markers that would have to be present, and no partial write is left
  behind because the check runs before the write.
- A target that exists but cannot be read is not a refusal this tool owns: the
  filesystem error surfaces unchanged and nothing is written.
