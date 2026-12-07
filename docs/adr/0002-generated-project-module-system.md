# ADR generated.001 - the generated project is an ES module

- Status: accepted
- Date: 2026-12-07
- Work unit: issue 8

## Context

`init` emits a NestJS project. Two questions have to be answered before the first
template is written, because they decide every import in the emitted tree: which
module system the generated project uses, and which test runner setup follows from
it.

NestJS 12 ships as ES modules only. `@nestjs/common@12.6.3` declares `"type":
"module"`, `main: "./index.js"`, and an `exports` map with no `require` condition.
There is no CommonJS entry point to require.

## Decision

The generated project is an ES module:

- `package.json` carries `"type": "module"`.
- `tsconfig.json` uses `module: "nodenext"` and `moduleResolution: "nodenext"`, so
  the compiler checks exactly what Node will do at run time.
- Every relative import in the emitted source names the emitted file with a `.js`
  suffix, because Node's ESM resolver does no extension guessing.
- `main.ts` imports `reflect-metadata` first, before any Nest import.
- jest runs through `node --experimental-vm-modules node_modules/jest/bin/jest.js`,
  with `ts-jest` in `useESM` mode, `extensionsToTreatAsEsm: [".ts"]` and a
  `moduleNameMapper` entry that strips the `.js` suffix back to the source file.
  That is the same recipe this repository runs on itself.
- `verbatimModuleSyntax` is on, so a type-only import in a Nest decorator position
  is a compile error rather than a runtime `SyntaxError` from the ESM linker.

## Alternatives considered

- **Pin NestJS 11 to keep CommonJS.** Original NestJS releases are CommonJS, so the
  template would compile with no ESM work. It buys a template that is born on a
  module system its own framework has left, and every dependency added later has to
  keep working under it.
- **`"type": "module"` with `moduleResolution: "bundler"`.** It hides the `.js`
  suffix requirement, but the project does not use a bundler: it runs `tsc` output
  directly under Node, so the compiler would stop modelling the run time.
- **Build to ESM but keep the source CommonJS-shaped with `require` interop.** The
  output would still be ESM; the source would lie about it.

## Consequences

- The generated project and this generator use the same module system, so one
  mental model covers both, and the jest setup is a known-good copy rather than a
  new experiment.
- Every emitted import carries `.js`. It looks redundant next to the `.ts` source
  and is not: it is what Node resolves.
- A type-only Nest import that is written as a value import fails the type check
  instead of failing at run time under the test runner, which is where the first
  acceptance run found it.
- The generated project cannot be consumed by a CommonJS `require` of its own
  modules. Nothing in scope does that: it is an application, not a library.
- If NestJS ever ships dual output again, this ADR is the one place to revise.
