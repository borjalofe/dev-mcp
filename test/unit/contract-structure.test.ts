import { readFileSync } from "node:fs";

import { ENDPOINT_SCHEMA_DRAFT, schemaDocument, validateStructure } from "../../src/contract/schema.js";

const read = (relative: string): string =>
  readFileSync(new URL(relative, import.meta.url), "utf8");

const EXAMPLE = JSON.parse(
  read("../../docs/proposals/examples/v1/set-product-active.endpoint.json"),
) as unknown;

type Mutation = (document: any) => void;

const clone = (): any => structuredClone(EXAMPLE);

const violationsFor = (mutate: Mutation) => {
  const document = clone();
  mutate(document);
  return validateStructure(document);
};

const rejects = (label: string, mutate: Mutation, pointer: string, message: RegExp): void => {
  it(`rejects ${label}`, () => {
    const violations = violationsFor(mutate);
    expect(violations.length).toBeGreaterThan(0);
    expect(violations).toContainEqual(
      expect.objectContaining({ pointer, message: expect.stringMatching(message) }),
    );
  });
};

describe("the schema the tool ships", () => {
  it("is the published proposal byte for byte", () => {
    expect(read("../../src/contract/v1-endpoint.schema.json")).toBe(
      read("../../docs/proposals/v1-endpoint.schema.json"),
    );
  });

  it("declares the draft the validator implements", () => {
    expect((schemaDocument as { $schema?: string }).$schema).toBe(ENDPOINT_SCHEMA_DRAFT);
    expect(ENDPOINT_SCHEMA_DRAFT).toBe("https://json-schema.org/draft/2020-12/schema");
  });
});

describe("what the shipped schema rejects", () => {
  it("accepts the example document", () => {
    expect(validateStructure(EXAMPLE)).toEqual([]);
  });

  rejects("a resource that is not declared", (d) => delete d.endpoint.resource, "/endpoint", /required property 'resource'/);

  rejects("a field type outside the value types", (d) => (d.endpoint.resource.fields[0].type = "file"), "/endpoint/resource/fields/0/type", /allowed values|constant/);

  rejects("a representation other than rest", (d) => (d.project.api.representation = "siren"), "/project/api/representation", /allowed values|constant/);

  rejects("the DELETE method", (d) => (d.endpoint.method = "DELETE"), "/endpoint/method", /allowed values|constant/);

  rejects("a pattern outside the subset", (d) => (d.endpoint.useCase.pattern = "resource-delete"), "/endpoint/useCase/pattern", /allowed values|constant/);

  rejects("an unknown root property", (d) => (d.extra = true), "", /additional properties/);

  rejects("a response body outside the shapes", (d) => (d.endpoint.responses[0].body = "file"), "/endpoint/responses/0/body", /allowed values|constant/);

  rejects("a lowercase error code", (d) => (d.endpoint.responses[2].error = "product_not_found"), "/endpoint/responses/2/error", /pattern/);

  rejects("a path without its leading slash", (d) => (d.endpoint.path = "products/:uid/active"), "/endpoint/path", /pattern/);

  rejects("a document with no stories", (d) => (d.stories = []), "/stories", /fewer than 1 items/);

  rejects("another schema version", (d) => (d.schemaVersion = "1.1.0"), "/schemaVersion", /allowed values|constant/);

  rejects("an uppercase module name", (d) => (d.endpoint.module = "Products"), "/endpoint/module", /pattern/);

  rejects("an output kind outside the contract", (d) => (d.endpoint.useCase.output = { kind: "transfer-result" }), "/endpoint/useCase/output/kind", /allowed values|constant/);

  rejects("a document with no responses", (d) => delete d.endpoint.responses, "/endpoint", /required property 'responses'/);

  rejects("a value type outside the enum", (d) => (d.endpoint.resource.fields[1].type = "array"), "/endpoint/resource/fields/1/type", /allowed values|constant/);
});
