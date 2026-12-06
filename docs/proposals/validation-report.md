# Proposal validation evidence

Status: design-artifact checks only. No MCP or generated application exists in this repository. The proposal and JSON files remain uncommitted.

## Checked artifacts

- [Reviewable proposal](mvp-generation-contract.md)
- [Generation contract JSON Schema](generation-contract.schema.json), contract format 1.1.0
- [Product contract example](examples/product.contract.json), `kind: crud`
- [Feature example](examples/set-product-active.feature.json), `kind: feature`
- [Endpoint example](examples/set-product-active.endpoint.json), `kind: endpoint`

## Observed results

| Check | Observed outcome |
| --- | --- |
| Schema meta-validation | `Draft202012Validator.check_schema` passed. |
| Accepted documents | Three of three: the CRUD, feature and endpoint examples validated with explicit format checking. |
| Rejection mutations | 41 of 41 rejected, over all three document kinds. |
| Sample semantic checks | Story and criterion identifiers unique and disjoint; feature input names unique; the endpoint references an existing feature name and binds its path parameter. |
| Traceability | All eight CRUD criterion IDs still occur in the proposal's artifact and test table. |
| Basic structure | Every linked artifact exists; no trailing whitespace, tabs or non-ASCII quotation marks in the proposal. |
| Docker reference artifacts | `docker compose config` exits 0 with `POSTGRES_PASSWORD` set and 15 without it. `docker buildx bake --print` parses the bake file; the `default` group resolves to `production-nestjs` with tags `example_app:local` and the three build args, the `gate` group resolves to `production-nestjs-check`. All 12 `RUN` blocks pass `sh -n`. No literal credential in the Compose file. |

Reproduce the schema and example check from the repository root with the installed `jsonschema` package:

```bash
python3 - <<'PY'
import json
import re
from datetime import datetime
from pathlib import Path
from jsonschema import Draft202012Validator, FormatChecker

root = Path('docs/proposals')
schema = json.loads((root / 'generation-contract.schema.json').read_text())
docs = [
    root / 'examples/product.contract.json',
    root / 'examples/set-product-active.feature.json',
    root / 'examples/set-product-active.endpoint.json',
]
checker = FormatChecker()

@checker.checks('date-time', raises=(ValueError,))
def iso_datetime(value):
    if not isinstance(value, str):
        return True
    pattern = r'\d{4}-\d{2}-\d{2}[Tt]\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:[Zz]|[+-]\d{2}:\d{2})'
    if re.fullmatch(pattern, value) is None:
        return False
    return datetime.fromisoformat(value.upper().replace('Z', '+00:00')).tzinfo is not None

Draft202012Validator.check_schema(schema)
validator = Draft202012Validator(schema, format_checker=checker)
for path in docs:
    validator.validate(json.loads(path.read_text()))
    print('PASS: ' + path.name)
PY
```

This short reproduction validates the three saved documents, not the separate 41-case mutation exercise. The mutation battery ran from a temporary script outside the repository; it is not a committed test.
### Rejected mutations

Checked against the CRUD example: unknown root property; unknown field property; unknown `kind`; a CRUD document claiming another kind; missing schema version; a 1.0.0 version stamp; a field type outside the supported six; string and boolean defaults for a number; an array default for a scalar; a null default without nullability; invalid UUID, date-time and email defaults; a non-empty relations array; an unsupported profile; an unsupported representation; an incorrect version header; a wrong missing-version status; hard delete; all-or-nothing import; cursor pagination; a field without `required`; a criterion without examples; a name starting with an uppercase letter; a missing operation; an identifier that is not generated; a story without criteria.

Checked against the feature example: an unknown pattern; an unknown implementation strategy; a handoff without acceptance criteria; a resource output without cardinality; persistence-only metadata on a use-case value; an extra feature property; an unknown transaction mode; a domain error without a condition.

Checked against the endpoint example: an unsupported HTTP method; a path without a leading slash; an out-of-range status; creation mode carrying a reference instead of a definition; missing responses; an unknown binding source; a feature payload on an endpoint document.

Accepted aliases remain only where the proposal says so: zero, `false`, empty strings, typed array defaults, nullable `null` and the conventional REST representation. All mutations used independent deep copies; the saved examples were not modified.

These are structural checks against a proposal schema, not tests of executable generator commands. Story text is not treated as executable business logic.

## Reference artifacts of the generated project

[assets/generated-project](assets/generated-project/) holds the hand-written reference Dockerfile, bake file, Compose file, `.dockerignore` and their own README. They are the specification a template must later reproduce at the same paths; nothing renders them.

Observed with the Docker tooling installed on this machine (Docker 27.3.1, buildx 0.17.1, Compose 2.29.7). The checks live in the artifact directory and run with `sh verify.sh`:

```text
PASS  extracted 13 RUN blocks, matching 13 RUN lines
PASS  every RUN block passes sh -n (13 blocks)
PASS  runtime stages copy only from evidence
PASS  no APP_NAME, ALLOW_* or turbo leftovers outside comments
PASS  bake file parses
PASS  default group resolves to production-nestjs
PASS  gate group resolves to production-nestjs-check
PASS  self-verification target sets FAIL_SECURITY_CHECK=1
PASS  compose config succeeds with POSTGRES_PASSWORD set
PASS  compose config refuses to run without POSTGRES_PASSWORD
PASS  no literal credential value in docker-compose.yml
PASS  credential scan detects a planted literal value and a planted DSN password
RESULT: ALL CHECKS PASSED
```

Two early failures came from the checks, not the files: the leftover scan matched a comment that names `APP_NAME` only to say it is gone, and the credential scan matched the text inside `${POSTGRES_PASSWORD:?...}`. Both checks were corrected; the artifacts were not changed to satisfy them. The last check is a negative control, because a scan that cannot fail would make the clean pass meaningless.

## Independent verification

A separate verifier audited the artifacts against section 9 and reported one blocker: `evidence` copied the production dependency tree over the build tree, and a Docker `COPY` into an existing directory merges rather than replaces, so devDependencies reached the runtime image. Four fixes followed, described in the assets README: the dependency tree is now replaced, the self-verification control became an automatable bake target, the size measurement rejects a non-numeric reading instead of passing at 0 MiB, and `.npmrc` is excluded from the build context.

Two documented claims were narrowed as a result: the gate proves the reports exist but not that the suite was non-empty, so the jest configuration must set `passWithNoTests: false`; and `.dockerignore` belongs to section 9 prose, not to the section 11 layout listing.

One verifier advisory was wrong and is not applied: it stated that `ENV CI=true` propagates into the runtime image. It does not, because the runtime stage starts from `node:22.23.5-bookworm-slim` and never inherits from `tools`.

Not run: no image was built. `pnpm install`, `prisma generate`, the Nest build, the unit suite, coverage artifacts, `du` size reports, `docker compose up`, migrations, integration and e2e against PostgreSQL are all unexecuted. `MAX_RUNTIME_MB=200` is a placeholder default, and `postgres:18.7` is a tag to confirm on the first real build.

## Contract format change

Contract format 1.0.0 described the CRUD shape alone. Format 1.1.0 adds the `feature` and `endpoint` variants as a closed discriminated union and keeps the CRUD definitions unchanged. The version value is a single accepted constant, so a 1.0.0 document is rejected until its version is restamped, and the restamped document is then validated by the same CRUD rules. Keeping one accepted version prevents a document from claiming shapes the proposal has not specified.

The schema identifier changed to `urn:dev-mcp:proposal:generation-contract:1.1.0`.

Deliberately still closed: relation policies are constrained to an empty array, pattern parameters carry no properties, and the import tracking API and JSON file envelope are absent. Each of those is marked PENDING in the proposal; the schema accepts nothing there rather than accepting a guess.

## Initial failed check and resolution

The first format-checking run exited 1 with:

```text
PASS: Draft 2020-12 schema and product example
AssertionError: ('invalid date default', True, [])
```

Diagnosis: the installed `jsonschema` format checker had UUID and email support but no optional `date-time` checker. The JSON Schema was not changed to make the test pass. The run then registered a local ISO date-time checker, and this report's script keeps doing so. Full RFC 3339 edge-case coverage, including leap seconds, is not established.

The first run of the extended battery also failed, and both causes were real:

- Domain error codes such as `PRODUCT_NOT_FOUND` failed the applied pattern. The pattern came from rule identifiers, whose style is `P-CREATE`. Error codes now have their own pattern that permits underscores.
- One mutation changed only a default value on a `string` field, which is valid by design. The mutation was corrected to declare the field as `email`, so the rejection tests the format rule instead of a wrong assumption.

The `python` command was unavailable (exit 127); checks used the available `python3`. No dependencies were installed.

## Native assessment and functional limits

A read-only native assessment could not bind the candidate because all proposal files are untracked and native requires an explicit untracked declaration. It returned no candidate, no review verdict and a self-verification plan without an independent verifier. No native review was started, no files were staged, and no approval is claimed.

Not run: Plop rendering, MCP tool calls, NestJS compilation, unit/integration/e2e application tests, PostgreSQL, Docker Compose, the image pipeline, migrations, CI, hooks, Git commit/push, remote synchronization or any package publication. These are not applicable executable checks for this proposal-only delivery and remain required before claiming an implemented generator.
