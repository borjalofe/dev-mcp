import { readFileSync } from "node:fs";

import { loadEndpointDocument } from "../../src/contract/load.js";
import { validateStructure } from "../../src/contract/schema.js";

const read = (relative: string): string =>
  readFileSync(new URL(relative, import.meta.url), "utf8");

const EXAMPLE_TEXT = read("../../docs/proposals/examples/v1/set-product-active.endpoint.json");

type Mutation = (document: any) => void;

const document = (): any => JSON.parse(EXAMPLE_TEXT) as any;

const semanticsOf = (mutate: Mutation) => {
  const mutated = document();
  mutate(mutated);
  // A semantic case only counts when the schema itself is satisfied, otherwise
  // the test would be proving the structural gate a second time.
  expect(validateStructure(mutated)).toEqual([]);
  const result = loadEndpointDocument(JSON.stringify(mutated));
  if (result.ok) {
    throw new Error("the loader accepted a document with a semantic violation");
  }
  return result.violations;
};

const rejects = (label: string, mutate: Mutation, pointer: string, message: RegExp): void => {
  it(`rejects ${label}`, () => {
    expect(semanticsOf(mutate)).toContainEqual(
      expect.objectContaining({ pointer, message: expect.stringMatching(message) }),
    );
  });
};

describe("semantic checks the schema cannot express", () => {
  it("accepts the example document", () => {
    const result = loadEndpointDocument(EXAMPLE_TEXT);
    expect(result.ok ? [] : result.violations).toEqual([]);
  });

  rejects("a path parameter with no binding", (d) => (d.endpoint.path = "/products/:id/active"), "/endpoint/path", /path parameters without a binding: id/);

  rejects("a response error that is not declared", (d) => (d.endpoint.responses[2].error = "PRODUCT_MISSING"), "/endpoint/responses/2/error", /response error "PRODUCT_MISSING" is not declared in use case errors/);

  rejects("a response status that disagrees with the declared one", (d) => (d.endpoint.responses[2].status = 409), "/endpoint/responses/2/status", /response status 409 disagrees with declared status 404 for PRODUCT_NOT_FOUND/);

  rejects("a pattern the method cannot serve", (d) => (d.endpoint.method = "GET"), "/endpoint/method", /pattern field-update requires PATCH/);

  rejects("an identifier that is not a declared field", (d) => (d.endpoint.resource.identifier = "productId"), "/endpoint/resource/identifier", /identifier "productId" is not a declared field/);

  rejects("a binding target that is not an input", (d) => (d.endpoint.request[1].target = "enabled"), "/endpoint/request/1/target", /binding target "enabled" is not declared in use case input or identifier/);

  rejects("an error response with no error code", (d) => delete d.endpoint.responses[2].error, "/endpoint/responses/2", /error response 404 does not name an error code/);

  rejects("two acceptance criteria with the same id", (d) => (d.stories[0].acceptanceCriteria[1].id = d.stories[0].acceptanceCriteria[0].id), "/stories/0/acceptanceCriteria/1/id", /duplicate acceptance criterion ids: E-ACTIVE-OK/);

  rejects("two fields with the same name", (d) => (d.endpoint.resource.fields[1].name = "uid"), "/endpoint/resource/fields/1/name", /duplicate resource field name "uid"/);

  rejects("an identifier whose type cannot carry identity", (d) => (d.endpoint.resource.fields[0].type = "date"), "/endpoint/resource/identifier", /identifier type "date" cannot be an identity/);

  rejects("a path binding with no path parameter", (d) => (d.endpoint.request[0].name = "id"), "/endpoint/request/0/name", /path binding "id" has no path parameter/);

  rejects("a story id reused as a criterion id", (d) => (d.stories[0].acceptanceCriteria[0].id = "E-ACTIVE"), "/stories/0/acceptanceCriteria/0/id", /story id "E-ACTIVE" is reused as a criterion id/);

  rejects("a criterion id duplicated across stories", (d) => {
    d.stories.push({ ...d.stories[0], id: "E-SECOND", acceptanceCriteria: [{ ...d.stories[0].acceptanceCriteria[0] }] });
  }, "/stories/1/acceptanceCriteria/0/id", /duplicate acceptance criterion ids: E-ACTIVE-OK/);

  rejects("two use case inputs with the same name", (d) => (d.endpoint.useCase.input[1].name = "uid"), "/endpoint/useCase/input/1/name", /duplicate use case input name "uid"/);
});
