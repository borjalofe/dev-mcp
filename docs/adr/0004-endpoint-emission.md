# ADR core.004 - an endpoint is rendered by Handlebars and registered across three regions

- Status: accepted
- Date: 2026-12-08
- Work unit: issues 10 and 11

## Context

`add endpoint` writes a module slice for one endpoint document: an entity, a
repository port and its in-memory adapter, the error classes the document names,
a DTO, a use case, a controller, the module that binds them, and the e2e test that
plays the document's stories.

None of that serves a route on its own. NestJS answers a request when the module is
imported into the application module and registered in its `imports` list, and a
domain error answers its status when the code it carries is in the project's
code-to-status map. So one document touches three files the project already owns:

```text
src/<module>/<module>.module.ts        controllers and providers
src/common/errors/error-status.ts      the code-to-status map
src/app.module.ts                      the module import and its registration
```

Two questions had to be answered before writing any of it.

**How a template becomes text.** `init` renders through `node-plop`, because it
asks prompts and applies a conflict policy. An endpoint asks nothing, and its
conflict policy is the emitter's own: a file that exists with different content is
a conflict, never an overwrite. Plop's only remaining contribution was the
Handlebars pipeline, and that pipeline escapes by default, so a template line
`import { ValidationFailedError } from "../product.errors.js";` reached disk as
`from &quot;../product.errors.js&quot;`. Code generation has no reason to escape
anything.

**Where an endpoint's codes become statuses.** The generated `DomainError` carries
`code`, `message` and `details`; it deliberately carries no status. `error-status.ts`
holds the single map that turns a code into one, and its own comment already says
that a generated endpoint registers its pairs there.

## Decision

**Render with Handlebars directly, with `noEscape: true`.** `src/endpoint/run.ts`
creates one isolated Handlebars environment, compiles each planned template from
`templates/endpoint/`, and renders into memory. A template that fails throws before
the project is touched, and rendering in memory removes the staging directory the
plop path needed. `init` keeps plop.

**Patch three regions, in dependency order: the endpoint's module, the status map,
the application module.** The application module goes last because it is the entry
that makes the route reachable: a run that fails after the endpoint module and the
status map landed leaves a project that compiles and answers no new route, which
the next `add endpoint` fixes by finishing the same work. Writing it first would
leave a project that does not compile.

**Two identities, kept apart.** The HTTP surface takes its files and its class names
from the operation: the controller, the DTO, the test and the summary. The use case
takes its file, its class and its input type from the use case the document names,
because two routes may bind one domain operation and a shared file has to be spelled
the same way by both. Deriving both from one field is what a first draft did, and it
wrote two controllers with one class name and one import line that pointed at the
wrong file - a project that compiled nothing, from a document the loader accepted.

**Three new marker regions, declared in ADR `core.003` as the way to add one:**
`module-imports` and `module-registrations` inside `src/app.module.ts`, and
`error-status` inside the object literal of `STATUS_BY_CODE`. The import line and
the `imports` entry are one edit each, because the generator never rewrites an
import block.

**Only codes the map does not hold are inserted.** `VALIDATION_FAILED` already
answers 400 in every generated project, and a second copy of a key in one object
literal does not compile. The emitter reads the map, collects the registered
codes, and skips them; the error class for a known code is still emitted, because
the endpoint throws its own instance.

**Compare before writing.** Each planned file is compared with what is on disk:
absent means create, identical means leave alone, different means `file-conflict`.
A different file under a generated name belongs to a different endpoint, and it is
not this run's to overwrite.

**A pattern owns the files it decides, and only those.** `templates/endpoint/` is
split by who varies: `shared/` holds the files one resource needs once (entity,
port, adapter, errors, module), `dto.ts.hbs` and `controller.ts.hbs` sit at the root
because one template reads the pattern from the view, and `individual-query/` and
`field-update/` hold the two files a pattern actually decides - the use case and the
e2e test. `planEndpointFiles` writes `${view.pattern}/use-case.ts.hbs` and
`${view.pattern}/e2e.ts.hbs`, so a third pattern is a directory plus a view branch,
and the files a second endpoint of the same resource shares stay byte-identical
instead of drifting into a `file-conflict`.

**The port carries the write from the first pattern that needs one.** A
`field-update` use case reads the record, merges the declared fields and writes it
back through `save`, which the port declares and the in-memory adapter implements
as an upsert keyed by the record's own identifier. The alternative - mutating the
object the adapter handed out - would work for this adapter and break the moment
the port is swapped, which is the whole point of the port. `save` lands in the
shared port template, so the read endpoint of the same resource gains it too and
reports the file as unchanged only because both runs render it identically.

**A field-update DTO parses the whole request, not the body alone.** The controller
hands the parser `{...params, ...body}`, and the schema validates both carriers in
one place: the path value arrives as text and is coerced, the body value keeps the
type the document declares (`z.boolean()` for a boolean, not the string carrier the
query path uses). One parse function, one error, one shape - the body is not a
second request pipeline.

## Alternatives rejected

- **Triple-stash `{{{value}}}` in every template.** It works and it is invisible
  at the call site: the next template author writes `{{value}}` again, and the bug
  comes back as escaped quotes in one file. Turning escaping off once is a decision
  the emitter states; a per-tag convention is a trap.
- **Post-processing `&quot;` back into `"`.** It cannot tell a mangled quote from a
  quote the template meant to print, and it hides the real cause.
- **Keep plop with a staging directory.** Staging exists to satisfy a conflict
  policy the emitter overrides anyway, and it turns a template error into a
  partially written staging tree to clean up.
- **Give each `DomainError` subclass its own `status` field.** Two places would
  then answer "what status does this code have", and they would drift: the filter
  reads the map, not the class.
- **Pass the entity to `@ApiResponse({ type: Product })`.** The entity is an
  interface, which is a type and not a value, so the decorator does not compile.
  The generated decorators document the status and the description; the shape
  lives in the entity file.

## Consequences

- The emitted file set for one document is fixed and testable: nine files, plus an
  entry in each of the three patched files. `test/unit/endpoint-emit.test.ts`
  asserts the file list, the escaped-quote gate, the registration and the second
  run's `unchanged` set.
- `templates/endpoint/**` joins `templates/init/**` in the published package.
- An endpoint whose codes are all known patches two files instead of three, so the
  `patched` list differs between a novel code and a reused one. That is reported,
  not hidden.
- A project generated before issue 10 has no `module-imports`,
  `module-registrations` or `error-status` markers. It is refused with the exact
  markers it needs, and regenerating it is the fix. Nothing published depends on
  the earlier layout, because nothing is published.
- The status map stays the one place a code becomes a status, so the filter, the
  error body and the endpoint's own classes cannot disagree.
