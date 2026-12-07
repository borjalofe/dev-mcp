# Issue 8 — `init` with the project template set and a golden test

Work unit: tracker issue 8, milestone M1 Generator core, parent concern E2 Scaffolding.
Branch `issue/8-init`, one pull request closing the issue.

## Specs

S1. Scope, quoted from the issue body: "A PlopJS generator plus Handlebars
templates for the generated project tree: version guard, health endpoint, error
filter, REST container, README banner, `package.json` and `tsconfig`. `init`
writes into an empty directory only."

S2. Not in scope, quoted: "Endpoints, database, Docker."

S3. Acceptance, quoted: "`init` into an empty directory produces a project where
`tsc --noEmit`, `npm test` and `npm run build` are green."

S4. Acceptance, quoted: "A golden test pins the emitted tree byte for byte."

S5. Acceptance, quoted: "A non-empty destination and an existing `package.json`
are both refused without writing."

S6. Evidence, quoted: "The three command outputs plus the golden diff."

S7. Trace, quoted: "Parent concern: E2. One branch, one pull request, one
Conventional Commit work unit."

S8. Command surface, from `docs/proposals/v1-endpoint-pack.md:34`, quoted:
"`npx @borjalofe/dev-mcp init --name product-api [--dir .] [--version-header X-API-Version]`".

S9. Emitted tree, from `docs/proposals/v1-endpoint-pack.md:42-53`, quoted:
"`package.json` nest, zod, swagger, jest, supertest / `tsconfig.json` strict /
`jest.config.js` unit + e2e projects / `src/main.ts` bootstrap, version guard,
error filter, honest README banner / `src/app.module.ts` / `src/version/` header
constant, decorator, guard / `src/health/` liveness and readiness /
`src/common/errors/` domain error, HTTP mapping, stable error body /
`src/common/http/` REST container with pagination metadata /
`test/smoke.e2e-spec.ts` / `README.md`".

S10. Container shape, from `docs/proposals/mvp-generation-contract.md:181`,
quoted: "**APPROVED conventional container:** `items` plus `pagination`."

S11. Pagination defaults, from `docs/proposals/mvp-generation-contract.md:198`,
quoted: "**APPROVED defaults:** page 1, page size 25, maximum page size 100".

S12. Version header rule, from `docs/proposals/mvp-generation-contract.md:157`,
quoted: "**AGREED:** `X-API-Version` is mandatory. Absence, a malformed value or
an unsupported value returns **HTTP 400** with a documented error code."

S13. Health exemption, from `docs/proposals/mvp-generation-contract.md:159`,
quoted: "**AGREED exemption:** the operational health endpoints in section 9 are
not operations of the versioned API and do not require `X-API-Version`."

S14. Health paths, from `docs/proposals/mvp-generation-contract.md:288-289`:
`/health/live` and `/health/ready`.

S15. Durability claim, from `docs/proposals/v1-endpoint-pack.md:105`, quoted:
"Nothing persists. The README must say it in the first paragraph, and no endpoint
may imply durability."

S16. Quality gate, from `docs/proposals/v1-endpoint-pack.md:56`, quoted:
"No ESLint or Prettier in v1 on purpose: the quality gate is `tsc --noEmit` plus
tests."

S17. Empty-tree rule, from `docs/proposals/mvp-generation-contract.md:50`,
quoted: "ignore only `.git` metadata when checking an otherwise empty working
tree".

S18. No network in checks, from `docs/proposals/v1-endpoint-pack.md:91`,
quoted: "No network, no database, no Docker in any check." The *generated*
project's tests must hold this; installing its dependencies is setup, not a
check.

## Decisions

D1. **The PlopJS engine is `node-plop@0.32.3`, not `plop@4.0.5`.** Probed:
`plop@4.0.5` is `"type": "module"` with `main: ./src/plop.js`, and its `Plop`
export is a `Liftoff` instance, so `new Plop({})` throws
`TypeError: Plop is not a constructor`. It ships a CLI with no programmatic
entry. `node-plop` is the engine that CLI drives: `nodePlop(undefined,
{destBasePath, force})` plus `setGenerator` and `getGenerator(name).runActions`
works, renders `{{name}}`, and refuses an existing file when `force: false`.
The pinned matrix row `plop` becomes `node-plop`, and `handlebars` stays pinned
for content. S1 still holds: this is a PlopJS generator, and the templates are
Handlebars. The direct `handlebars` pin is not imported by this package; it
holds the renderer version that `node-plop`'s own range `^4.7.8` resolves to
(`npm ls handlebars` reports a single deduped `4.7.10`), so the renderer cannot
drift under a pinned engine.

D2. **Two stages, so a refusal cannot leave a partial tree.** The generator runs
with `destBasePath` pointing at a fresh temporary directory; the emitted tree is
inspected and only then copied into the destination, which is pre-flighted first
(destination must contain nothing but `.git`, and no planned path may exist).
A template error therefore surfaces before the destination is touched.

D3. **Templates ship inside the package.** `templates/init/**` is added to
`files`, and resolved from `import.meta.url` so the same code works from `dist/`
and from `src/` under jest.

D4. **The generated project pins exact versions, no ranges**, matching the
registry at build time: `@nestjs/common`, `@nestjs/core`,
`@nestjs/platform-express`, `@nestjs/testing` `12.6.3`,
`@nestjs/swagger` `12.1.3`, `reflect-metadata` `0.2.2`, `rxjs` `7.8.2`,
`zod` `4.6.7`, `swagger-ui-express` `5.0.1`, `jest` `30.5.2`,
`ts-jest` `29.4.15`, `@types/jest` `30.0.0`, `@types/node` `22.20.7`,
`typescript` `6.0.2`, `supertest` `7.3.2`, `@types/supertest` `7.2.1`.

D5. **The version guard has one error code for all three failure modes**,
`UNSUPPORTED_API_VERSION`, because S12 fixes a single status and no document
names separate codes. Supported versions are `["1"]`, and a generated project
changes them in one constant. Health endpoints opt out with a decorator, which
is how S13 becomes code instead of a special case in the guard.

D6. **The stable error body is `{"error": {"code", "message", "details"}}`.** No
document fixes the field names; the emitters in later issues and the e2e tests
need one shape, and nesting keeps the success body free of a `code` key. Codes
match the published schema pattern `^[A-Z][A-Z0-9_]*$`.

D7. **Pagination metadata is `{"page", "pageSize", "total", "totalPages"}`**,
with the S11 defaults in one constant, and page, size and maximum validated
there rather than per controller.

D8. **Health bodies are `{"status":"ok"}` for live and for a healthy ready**, and
`{"status":"unavailable"}` with 503 for an unhealthy ready. v1 has no database
and therefore nothing to check, so both answer `ok`; the 503 branch is the
contract the first adapter must honour, and the generated README states that
readiness grows a check with the first dependency instead of claiming one now.

D9. **Two unit tests and one e2e test ship with the generated project**: the
version guard's five cases, the pagination rules, and the smoke spec. Two, not
one, because the `unit` and `e2e` jest projects both use
`passWithNoTests: false`, and because the guard needs proof that the three
failure modes answer one code while the health routes are exempt.

D10. **CI proves the acceptance, not just the golden bytes.** A job generates a
project into a temporary directory and runs `npm install`, `npm run typecheck`,
`npm test` and `npm run build` there. S3 is a claim about a project that
compiles and tests, and pinning bytes alone does not test it. The job is
advisory, not a required status check: it needs a network install and the
generated project has no lockfile, so a registry hiccup must not be able to block
every pull request. The required checks stay `verify` and `docs-guard`.

D11. **The generated project is ESM** (`"type": "module"`, `module: nodenext`,
`moduleResolution: nodenext`, `.js` suffixes on relative imports). NestJS 12
ships ESM only: `@nestjs/common@12.6.3` declares `"type": "module"` with
`main: ./index.js` and no `require` condition. The first acceptance run proved
the consequence with `TS1479` on every Nest import and `TS1541` on the type-only
ones. The alternative — pinning Nest 11 to keep CommonJS — buys a legacy module
system in a greenfield template, so the template follows the runtime it targets.
Its jest setup therefore mirrors this repository's proven recipe: `ts-jest` with
`useESM`, `extensionsToTreatAsEsm`, and `node --experimental-vm-modules`.

D12. **The module-system decision is an ADR**, not only a paragraph here:
`docs/adr/0002-generated-project-module-system.md`, identifier `generated.001`.
It decides generated code, so it belongs to the `generated` namespace and not to
`core`. Consequence for the backlog: the marker-patching ADR planned for issue 9
becomes `0003`.

## Tasks

T1. Pinned matrix correction: `plop` → `node-plop@0.32.3` in `package.json` and
in the proposal matrix.
T2. RED: golden test over the generated tree, refusal tests (non-empty
destination, existing `package.json`, and the `.git` exception), argument
parsing tests. Commit: `2`.
T3. Templates under `templates/init/`, generator plan and copy stage in
`src/init/`, `init` wired into `src/cli.ts`. Commit: `3`.
T4. Shipping: `files` includes `templates`, tarball probe. Commit: `4`.
T5. Acceptance evidence: generate into a scratch directory, install, typecheck,
test, build; record the four outputs. Commit: `5`.
T6. CI job for the generated project. Commit: `5`.
T7. Documentation: README commands and emitted tree, proposal step 3 marked
done, this file. Commit: `6`.

## Log

L1. Human request, verbatim: «#20 mergeada, continua con #8».

L2. Issue body read in full from the tracker; it is the specification. The
command surface and the emitted tree come from the narrowing proposal, which the
issue references as scope, so both are quoted above rather than paraphrased.

L3. Vocabulary extraction over the proposals found five things `init` needs that
no document decides: the version-guard error code, the error body field names,
the `pagination` metadata keys, the `live` response body, and the README banner
text. D5 to D8 decide them, and are recorded here because the emitters in
issues 10 to 13 inherit them.

L4. Probe evidence for D1, run against the installed tree: `import("plop")`
exposes `['Plop', 'progressSpinner', 'run']`; `new Plop({})` throws
`TypeError: m.Plop is not a constructor`; `plop@4.0.5` has `main:
./src/plop.js` and `"type": "module"`. `node-plop@0.32.3` renders
`name={{name}}` to `name=product-api` into `destBasePath`, and a second run
reports `failures: [{"type":"add","error":"File already exists"}]`.

L5. First probe wrote `/home/borjalofe/Pro/mygit/dev-mcp/nested/a.txt` because
`destBasePath` defaults to the working directory. Removed immediately;
`git status --porcelain` was empty afterwards. Recorded because it is exactly
the failure mode D2's staging directory removes.

L6. RED observed before any implementation: the three new suites failed on
`Cannot find module .../src/init/args.js` and `.../src/init/run.js`, with the
64 existing tests still passing.

L7. First GREEN attempt failed on the "destination does not exist" case:
`preflight` rethrew the `ENOENT` from `readdir`. The cause was
`instanceof Error` in the error helper: jest runs each file in its own VM
context, so an error built by Node's `fs` does not share the `Error` prototype
the module checks against. The helper now reads `code` and `message`
structurally, and the case passes for the right reason rather than by widening
the catch.

L8. Golden fixtures generated once with `UPDATE_GOLDEN=1` into
`test/golden/init/`, 21 files, then compared by a plain run with the flag
unset. The flag writes the fixtures; the default run only reads them, so the
committed test cannot pass by regenerating what it compares against.

L9. The first acceptance run failed, and it was right to. In the generated
project, `npx tsc --noEmit` reported `TS1479` on every `@nestjs/*` import and
`TS1541` on the type-only ones: the template was CommonJS and NestJS 12 is ESM
only. The cause was measured, not guessed —
`node_modules/@nestjs/common/package.json` has `"type": "module"`, `main:
./index.js`, and no `require` condition. D11 is the response, plus `.js`
suffixes on every relative import, `reflect-metadata` as the first import of
`main.ts`, and the jest setup this repository already runs. The golden fixtures
were regenerated after the change, which is why the byte-for-byte test is not a
rubber stamp: it was written before the tree existed and re-derived once for a
real cause.

L10. The generator still matches S1 literally: `node-plop` renders Handlebars
templates. `plop` itself is only the CLI around that engine, so dropping it
removes a dependency whose programmatic surface is a `Liftoff` instance, not an
API.

L11. The second acceptance run failed on `TS1484`: `verbatimModuleSyntax` requires
`ArgumentsHost`, `ExceptionFilter`, `CanActivate` and `ExecutionContext` to be
type-only imports, and the same four were the runtime failure — jest's ESM loader
said `@nestjs/common` "does not provide an export named 'ArgumentsHost'", which
is the same fact reported at link time instead of at compile time. Fixed in the
templates, fixtures regenerated.

L12. The second run also taught me not to trust my own evidence: the script read
`npm run typecheck 2>&1 | tail -5; echo "exit=$?"`, so `exit=` reported `tail`'s
status, not the type check's. It printed `exit=0` next to four type errors. The
third run uses `set -o pipefail` and `PIPESTATUS[0]` per command, so every number
in the evidence is the installer's, the compiler's, the test run's or the build's
own exit code.

L13. S3 is satisfied, measured from a fresh scratch directory with the exit code
of each command and not of the pipe:

| Step | Command | Result |
| --- | --- | --- |
| generate | `node dist/cli.js init --name product-api --dir /tmp/accept8/product-api` | exit `0`, `created 21 files` |
| install | `npm install --no-audit --no-fund` | exit `0`, `added 428 packages in 49s` |
| type check | `npm run typecheck` | exit `0`, no output |
| tests | `npm test` | exit `0`, `3 passed, 3 total`, `13 passed, 13 total`, two projects |
| build | `npm run build` | exit `0`, `dist/` holds `main.js`, `app.module.js`, `common/`, `health/`, `version/` |

The only warning in the whole run is `EBADENGINE`: the local machine runs Node
`22.23.2` and the generated project requires `>=22.23.5 <23`. That is npm's warn
without `engine-strict`, which is exactly what the README says it is, and it does
not affect the result.

L14. Compiling is not running, so the generated project was booted too:
`PORT=3111 node dist/main.js` mapped `/health/live` and `/health/ready`, answered
`200 {"status":"ok"}` on both without any version header, and served Swagger at
`/docs` with `200`. The version guard is global, so a route outside the health
surface would have demanded the header; the health surface proving exempt is the
guard working, not the guard missing.

L15. `templates/` really ships. `npm pack` produced
`borjalofe-dev-mcp-0.1.0.tgz`; installing that tarball into an empty consumer
project put `node_modules/@borjalofe/dev-mcp/templates/init/**` on disk, and
`npx dev-mcp init --name packed-api --dir /tmp/accept8/packed-api` from outside
the repository created the 21 files. The golden test cannot prove this: it reads
the templates from the source tree, so only the packed install shows that `files`
and the `import.meta.url` resolution agree.

L16. The repository type check broke the moment the fixtures landed: `tsconfig`
included `test/**/*.ts`, so the golden tree was compiled as this package's code,
and it imports `@nestjs/common`, which this package does not depend on. Now
`test/golden` is excluded with the reason written next to the exclusion. The
fixtures are checked where they can be checked: the advisory CI job installs the
generated project against its own pinned versions and type checks it there.

L17. Delivery shape: two commits, `7331625` (the work unit) and `73d5c33` (this
record). The issue's trace asks for one Conventional Commit work unit and that is
what `7331625` is; the log entry that documents its own evidence cannot be
inside the commit it describes. The slice is well past the ~400-line convention
(2325 authored changed lines by the commit hook's count): it is not splittable
without cutting a generator away from its templates, and the golden test would
fail on every intermediate state. Recorded here so the reviewer sees the size
declared rather than discovered, and so a future work unit does not treat this
size as the norm.

The differential check the shared-CLI risk asked for, corrected: base `4b97bf7`
and this branch, built separately, each command's stdout and stderr compared with
`cmp` over the whole stream:

| Invocation | Exit base → head | stdout | stderr |
| --- | --- | --- | --- |
| `--version` | 0 → 0 | identical | identical |
| `-v` | 0 → 0 | identical | identical |
| no arguments | 0 → 0 | differs: the usage text | identical |
| `--help` | 1 → 1 | differs: the usage text | identical |
| unknown command | 1 → 1 | differs: the usage text | identical |
| `init` without `--name` | 1 → 2 | base prints the usage, head prints nothing | base empty, head prints the usage error |

The usage text differs on purpose: it now lists `[--version-header <header>]`
and stops saying `init` is unimplemented. That is S8 plus the project rule that
adding an option updates the help text that describes it. Nothing else moved: no
exit code changed except on `init`, which is the command the issue asks for, and
`--version` and `-v` are byte identical.

L18. My first differential claim was false, and an independent verifier caught
it. The first script piped each invocation through `head -3` before comparing, so
the usage bodies — which differ from line four on — were never compared, and it
reported `SAME` for three invocations that differ. The claim that went into the
pull request body came from that broken evidence. Corrected by `cmp` over the
whole stdout and stderr streams (L17's table), which is what the verifier had
measured. The lesson is not "be careful": it is that a comparison must cover the
entire artifact, because a truncating pipeline silently converts a difference
into a match.

Three more findings from the same review, all fixed in this record rather than
in code, because all three were statements that did not match the repository:
L17 said one commit where the branch has two; S18 cited
`v1-endpoint-pack.md:93` where the quoted line is `91`; and the README layout
listed `test/e2e/`, which does not exist on disk (the development section
already says the e2e project stays empty, so the layout line was redundant and
wrong).

L19. Independent verification ran as task `mxdhbhys-4-l0s2` (`gentle-ai-verify`,
read-only, nothing committed). Verdict: S1-S18 covered, four of them with a
caveat that belongs to the evidence rather than to the code. It reproduced the
generated project end to end (install, type check, 13 tests, build), proved the
golden test fails on a corrupted fixture and cannot regenerate, proved both
refusals leave the destination byte identical, proved `npm pack` ships
`templates/init/**`, and confirmed the pinned matrix matches `package.json` and
the lockfile row by row. It could not verify two things and said so: the literal
`npx @borjalofe/dev-mcp` prefix while the package is unpublished, and S18 under
an enforced network sandbox (static scan only). It also could not confirm the
`generated-project` CI job from the repository alone, so that was checked on the
runner instead: run `47870528790`, job `146808439173`, `success`, 33 s, log lines
`created 21 files in /home/runner/work/_temp/product-api`, `added 428 packages in
12s`, `Test Suites: 3 passed, 3 total`, `Tests: 13 passed, 13 total`. The two
required checks on the same head: `docs-guard` 18 s, `verify` 20 s, both `pass`.

L20. Its findings 1 to 3 were real statements about the repository that were
false, and are fixed in `f337bda`; finding 4 (the README listing `test/e2e/`) was
pre-existing and is fixed with it. Cause of finding 1, recorded so it is not
repeated: a comparison that truncates what it compares (`head -3` before `cmp`)
reports equality for anything that differs only past the cut. The fresh
comparison runs `cmp` over whole streams.

L21. Native review, attempt one. The candidate is the committed range
`4b97bf7..3713000`, 58 paths and 2904 changed lines, tier `high` because of the
agent escalation on item 3. Assess put `reviewDue: true` on `high_risk`, inspect
and start produced lineage `review-cdf5a45ab2b15e6f`, and the group capture
forecast four reviewer runs (risk, resilience, readability, reliability). It
returned **no verdict**: the reviewer model `nan/qwen3.8-flash` spent its whole
32768-token output budget on reasoning and emitted no text (`stopReason: length`,
`output: 32768`, `reasoning: 32768`, 129999 thinking characters) on the
readability lens. That is a generation failure on the host relay, not a finding
about the candidate: no lens reported, nothing was blocked, and no result was
substituted.

The authority survived the failure. Bound STATUS on the same lineage answers
`action: collect` with all four reviewer slots still open and the same candidate
trees (`initial_review_tree` equals `current_candidate_tree`), so the review can
be retried against this exact candidate without re-freezing anything, or left
unfinished. What it cannot do is count as a review: the candidate has no native
verdict, and this record does not claim one. Nothing here is an approval.
