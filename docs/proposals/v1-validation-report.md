# v1 loader validation report

Evidence for issue 7. Every row is a test in this repository; the last column is the
violation the test proves the loader can report. Run them with `npm test`.

The mutation list starts from the one the reference validation script used while the
format was being designed: all 23 of its mutations are reproduced one for one, plus 6
more cases the script checks without mutating for them. Each test asserts both the
pointer and the message, so a rejection for the wrong reason fails the test.

## Structural gate - `test/unit/contract-structure.test.ts`

| Test | Mutation | Pointer asserted | Message asserted |
| --- | --- | --- | --- |
| rejects a resource that is not declared | `endpoint.resource` removed | `/endpoint` | `must have required property 'resource'` |
| rejects a field type outside the value types | `fields[0].type = "file"` | `/endpoint/resource/fields/0/type` | allowed values or constant |
| rejects a representation other than rest | `project.api.representation = "siren"` | `/project/api/representation` | allowed values or constant |
| rejects the DELETE method | `endpoint.method = "DELETE"` | `/endpoint/method` | allowed values or constant |
| rejects a pattern outside the subset | `useCase.pattern = "resource-delete"` | `/endpoint/useCase/pattern` | allowed values or constant |
| rejects an unknown root property | `extra = true` | `` (the root) | `must NOT have additional properties` |
| rejects a response body outside the shapes | `responses[0].body = "file"` | `/endpoint/responses/0/body` | allowed values or constant |
| rejects a lowercase error code | `responses[2].error = "product_not_found"` | `/endpoint/responses/2/error` | `must match pattern` |
| rejects a path without its leading slash | `endpoint.path = "products/:uid/active"` | `/endpoint/path` | `must match pattern` |
| rejects a document with no stories | `stories = []` | `/stories` | `must NOT have fewer than 1 items` |
| rejects another schema version | `schemaVersion = "1.1.0"` | `/schemaVersion` | allowed values or constant |
| rejects an uppercase module name | `endpoint.module = "Products"` | `/endpoint/module` | `must match pattern` |
| rejects an output kind outside the contract | `useCase.output = { kind: "transfer-result" }` | `/endpoint/useCase/output/kind` | allowed values or constant |
| rejects a document with no responses | `endpoint.responses` removed | `/endpoint` | `must have required property 'responses'` |
| rejects a value type outside the enum | `fields[1].type = "array"` | `/endpoint/resource/fields/1/type` | allowed values or constant |

Two further tests in the same file guard the gate itself: the shipped schema is the
published proposal byte for byte, and the schema declares the draft the validator
implements.

## Semantic checks - `test/unit/contract-semantics.test.ts`

Each case asserts first that the schema still accepts the mutated document, so a
green test proves the document check and not the schema a second time.

| Test | Mutation | Pointer asserted | Message asserted |
| --- | --- | --- | --- |
| rejects a path parameter with no binding | `path = "/products/:id/active"` | `/endpoint/path` | `path parameters without a binding: id` |
| rejects a response error that is not declared | `responses[2].error = "PRODUCT_MISSING"` | `/endpoint/responses/2/error` | `response error "PRODUCT_MISSING" is not declared in use case errors` |
| rejects a response status that disagrees with the declared one | `responses[2].status = 409` | `/endpoint/responses/2/status` | `response status 409 disagrees with declared status 404 for PRODUCT_NOT_FOUND` |
| rejects a pattern the method cannot serve | `method = "GET"` on a field update | `/endpoint/method` | `pattern field-update requires PATCH` |
| rejects an identifier that is not a declared field | `resource.identifier = "productId"` | `/endpoint/resource/identifier` | `identifier "productId" is not a declared field` |
| rejects a binding target that is not an input | `request[1].target = "enabled"` | `/endpoint/request/1/target` | `binding target "enabled" is not declared in use case input or identifier` |
| rejects an error response with no error code | `responses[2].error` removed | `/endpoint/responses/2` | `error response 404 does not name an error code` |
| rejects two acceptance criteria with the same id | `acceptanceCriteria[1].id` copied from `[0]` | `/stories/0/acceptanceCriteria/1/id` | `duplicate acceptance criterion ids: E-ACTIVE-OK` |
| rejects two fields with the same name | `fields[1].name = "uid"` | `/endpoint/resource/fields/1/name` | `duplicate resource field name "uid"` |
| rejects an identifier whose type cannot carry identity | `fields[0].type = "date"` | `/endpoint/resource/identifier` | `identifier type "date" cannot be an identity` |
| rejects a path binding with no path parameter | `request[0].name = "id"` | `/endpoint/request/0/name` | `path binding "id" has no path parameter` |
| rejects a story id reused as a criterion id | `acceptanceCriteria[0].id = "E-ACTIVE"` | `/stories/0/acceptanceCriteria/0/id` | `story id "E-ACTIVE" is reused as a criterion id` |
| rejects a criterion id duplicated across stories | a second story carries a copy of an existing criterion | `/stories/1/acceptanceCriteria/0/id` | `duplicate acceptance criterion ids: E-ACTIVE-OK` |
| rejects two use case inputs with the same name | `useCase.input[1].name = "uid"` | `/endpoint/useCase/input/1/name` | `duplicate use case input name "uid"` |

The first test in the file is the acceptance half of the issue: the shipped example
passes the whole loader, structure and semantics.

## Loader behaviour - `test/unit/contract-load.test.ts`

| Test | What it proves |
| --- | --- |
| reports malformed JSON once, at the document root | a parse failure is one violation at the root, not an exception |
| reports a root that is not an object | an array is rejected by the structural gate |
| stops at the structural gate instead of piling semantic noise on top | semantic checks do not run on a document that has no shape |
| returns violations, never throws, on values no JSON document can hold | a symbol, a bigint, a function or `undefined` is a rejected document, not a crash |
| keeps the pointer and the message together | `formatViolation` renders `<pointer>: <message>` and the root as `$: <message>`, so a caller can locate a violation without parsing prose |

## Bounds of this evidence

This proves that the loader rejects the 29 mutations above and accepts the example.
It does not prove that the format is sufficient for the emitters: that is what issues
8 onwards are for. It also does not replace a review of the format itself, which was
approved with the proposal.

Two gaps are known and deliberate, because the reference script has the same
behaviour and closing them is not this work unit's decision:

- A path that repeats a parameter, such as `/products/:uid/:uid/active`, is
  accepted. The binding check compares sets, as the script does. It becomes a real
  question when routing exists, in issue 8 onwards.
- `resource.pluralName` is not required to derive from `resource.name`. The format
  states no derivation rule, so inventing one here would reject documents the
  published format allows.
