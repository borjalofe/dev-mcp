import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { EndpointDocument } from "../../src/contract/document.js";
import { loadEndpointDocument } from "../../src/contract/load.js";
import { buildView } from "../../src/endpoint/view.js";

const examples = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/proposals/examples/v1");

/**
 * A mutable copy of the example. The view reads a document, it never mutates one,
 * so a test that wants a different document says so by editing the copy's paths.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function draft(name = "get-product.endpoint.json"): Record<string, any> {
  return JSON.parse(readFileSync(resolve(examples, name), "utf8")) as Record<string, any>;
}

function load(name?: string): EndpointDocument {
  const result = loadEndpointDocument(readFileSync(resolve(examples, name ?? "get-product.endpoint.json"), "utf8"));
  if (!result.ok) {
    throw new Error(`the shipped example is not a valid document: ${JSON.stringify(result.violations)}`);
  }
  return result.document;
}

function viewOf(raw: Record<string, unknown>) {
  return buildView(raw as unknown as EndpointDocument);
}

describe("endpoint view", () => {
  it("names the HTTP surface from the operation and the use case from itself", () => {
    const raw = draft();
    raw.endpoint.operationId = "getProductDetails";
    raw.endpoint.path = "/products/:uid/details";

    const built = viewOf(raw);
    if (!built.ok) {
      throw new Error(`the document was refused: ${built.refusal}: ${built.message}`);
    }

    // The route is one artefact per operation: its file, its class, its parser.
    expect(built.view).toMatchObject({
      controllerClass: "GetProductDetailsController",
      controllerFile: "get-product-details.controller",
      dtoFile: "get-product-details.dto",
      parseFunction: "parseGetProductDetailsRequest",
      summary: "get product details",
    });
    // The use case is a domain operation two routes may bind, so it keeps the name
    // the document gave it, and the DTO imports its input type from that file.
    expect(built.view).toMatchObject({
      inputType: "GetProductInput",
      useCaseClass: "GetProductUseCase",
      useCaseFile: "get-product.use-case",
    });
  });

  it("names every file and symbol from the document", () => {
    const built = viewOf(draft());
    if (!built.ok) {
      throw new Error(`the example was refused: ${built.refusal}: ${built.message}`);
    }

    expect(built.view).toMatchObject({
      adapterClass: "InMemoryProductRepository",
      adapterFile: "in-memory-product.repository",
      controllerFile: "get-product.controller",
      dtoFile: "get-product.dto",
      entityFile: "product.entity",
      errorsFile: "get-product.errors",
      identifierClass: "Uid",
      moduleClass: "ProductsModule",
      moduleName: "products",
      portClass: "ProductRepository",
      portFile: "product.repository",
      portToken: "PRODUCT_REPOSITORY",
      resourceClass: "Product",
      useCaseClass: "GetProductUseCase",
      useCaseFile: "get-product.use-case",
    });
  });

  it("derives one error class per declared code, with its status and message", () => {
    const built = viewOf(draft());
    if (!built.ok) {
      throw new Error(built.message);
    }

    expect(built.view.errorClasses).toEqual([
      { className: "ProductNotFoundError", code: "PRODUCT_NOT_FOUND", message: "product not found", status: 404 },
      { className: "ValidationFailedError", code: "VALIDATION_FAILED", message: "validation failed", status: 400 },
    ]);
    expect(built.view.notFoundClass).toBe("ProductNotFoundError");
    expect(built.view.validationThrow).toBe("ValidationFailedError");
  });

  it("parses the request carriers with the types the use case declares", () => {
    const built = viewOf(draft());
    if (!built.ok) {
      throw new Error(built.message);
    }

    expect(built.view.zodFields).toEqual([{ name: "uid", schema: "z.uuid()" }]);
    expect(built.view.mappedFields).toEqual([{ name: "uid", target: "uid" }]);
    expect(built.view.inputFields).toEqual([{ name: "uid", optionalMark: "", tsType: "string" }]);
  });

  it("documents every declared response by status and description", () => {
    const built = viewOf(draft());
    if (!built.ok) {
      throw new Error(built.message);
    }

    expect(built.view.responseDecorators).toEqual([
      '@ApiResponse({ status: 200, description: "the product" })',
      '@ApiResponse({ status: 400, description: "VALIDATION_FAILED" })',
      '@ApiResponse({ status: 404, description: "PRODUCT_NOT_FOUND" })',
    ]);
  });

  it("seeds a value the document's types can hold", () => {
    const built = viewOf(draft());
    if (!built.ok) {
      throw new Error(built.message);
    }

    expect(built.view.seedFields).toEqual([
      { name: "uid", value: '"6f1b6b1e-9a1e-4b1e-8a1b-000000000001"' },
      { name: "sku", value: '"seed-sku"' },
      { name: "name", value: '"seed-name"' },
      { name: "active", value: "true" },
      { name: "createdAt", value: '"2026-01-01T00:00:00.000Z"' },
    ]);
  });

  it("refuses a pattern it has no emitter for, naming the pattern", () => {
    const raw = draft();
    raw.endpoint.useCase.pattern = "siren-list";

    expect(viewOf(raw)).toEqual({
      ok: false,
      refusal: "unsupported-pattern",
      message: expect.stringContaining("siren-list"),
    });
  });

  it("emits a collection route whose query surface comes from the pattern and the fields", () => {
    const built = viewOf(draft("list-products.endpoint.json"));
    if (!built.ok) {
      throw new Error(`the document was refused: ${built.refusal}: ${built.message}`);
    }

    expect(built.view.pattern).toBe("collection-query");
    expect(built.view.returnsCollection).toBe(true);
    expect(built.view.returnType).toBe("Container<Product>");
    // The route takes the query and no path parameter, so neither the import nor
    // the decorators keep the ones a read route needs.
    expect(built.view.nestImports).toBe("Controller, Get, Query");
    expect(built.view.swaggerImports).toContain("ApiQuery");
    expect(built.view.swaggerImports).not.toContain("ApiParam");
    // Every declared field is one filter and two sort directions, and nothing else
    // is: a document may not add a parameter the pattern does not accept.
    expect(built.view.filterFields).toEqual(["uid", "sku", "name", "active", "createdAt"]);
    expect(built.view.zodFields.map((field) => field.name)).toEqual([
      "page",
      "pageSize",
      "q",
      "sort",
      '"filter.uid"',
      '"filter.sku"',
      '"filter.name"',
      '"filter.active"',
      '"filter.createdAt"',
    ]);
    expect(built.view.zodFields.find((field) => field.name === "sort")?.schema).toContain('"sku:desc"');
    expect(built.view.queryDecorators).toHaveLength(9);
    // Search looks into the text fields only, and the seed identifier travels
    // unquoted because a query string is not TypeScript.
    expect(built.view.searchableFields).toBe('"sku", "name"');
    expect(built.view.sortField).toBe("sku");
    expect(built.view.filterSeedText).toBe("6f1b6b1e-9a1e-4b1e-8a1b-000000000001");
  });

  it("refuses a collection route that declares a path parameter", () => {
    const raw = draft("list-products.endpoint.json");
    raw.endpoint.request = [{ source: "path", name: "uid", target: "uid" }];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "path-identifier-mismatch" });
  });

  it("refuses a collection route that declares its own query binding", () => {
    const raw = draft("list-products.endpoint.json");
    raw.endpoint.request = [{ source: "query", name: "q", target: "q" }];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unsupported-binding" });
  });

  it("refuses a collection route that declares a 404 it can never answer", () => {
    const raw = draft("list-products.endpoint.json");
    raw.endpoint.useCase.errors.push({ code: "PRODUCT_NOT_FOUND", status: 404 });

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unexpected-not-found-error" });
  });

  it("refuses a collection route that returns one resource", () => {
    const raw = draft("list-products.endpoint.json");
    raw.endpoint.useCase.output = { kind: "resource", cardinality: "one" };

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unsupported-output" });
  });

  it("refuses a read route that carries a body", () => {
    const raw = draft();
    raw.endpoint.request = [{ source: "body", name: "uid", target: "uid" }];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unsupported-binding" });
  });

  it("emits a field-update route whose body carries the fields to change", () => {
    const built = viewOf(draft("set-product-active.endpoint.json"));
    if (!built.ok) {
      throw new Error(`the document was refused: ${built.refusal}: ${built.message}`);
    }

    expect(built.view).toMatchObject({
      acceptsBody: true,
      // The e2e writes a value the seed cannot already hold, or an update that
      // changed nothing would pass the test.
      bodySample: "{ active: false }",
      dtoRawType: "Record<string, unknown>",
      method: "PATCH",
      methodDecorator: "Patch",
      methodLower: "patch",
      nestImports: "Controller, Patch, Param, Body",
      pattern: "field-update",
      returnType: "Product",
      returnsResource: true,
      updateAssignments: ["active: input.active,"],
    });

    // A path value arrives as text and is coerced; a body value keeps its type.
    expect(built.view.zodFields).toEqual([
      { name: "uid", schema: "z.uuid()" },
      { name: "active", schema: "z.boolean()" },
    ]);
  });

  it("refuses a field-update that declares nothing to change", () => {
    const raw = draft("set-product-active.endpoint.json");
    raw.endpoint.request = [{ source: "path", name: "uid", target: "uid" }];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unsupported-binding" });
  });

  it("refuses a field-update that answers with a collection", () => {
    const raw = draft("set-product-active.endpoint.json");
    raw.endpoint.useCase.output = { kind: "resource", cardinality: "many" };

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unsupported-output" });
  });

  it("answers with no body when a field-update declares no output", () => {
    const raw = draft("set-product-active.endpoint.json");
    raw.endpoint.useCase.output = { kind: "none" };

    expect(viewOf(raw)).toMatchObject({
      ok: true,
      view: { returnType: "void", returnsResource: false },
    });
  });

  it("refuses a path whose parameter is not the identifier", () => {
    const raw = draft();
    raw.endpoint.request = [{ source: "path", name: "sku", target: "uid" }];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "path-identifier-mismatch" });
  });

  it("refuses an input nothing fills", () => {
    const raw = draft();
    raw.endpoint.useCase.input = [
      { name: "uid", type: "uuid", required: true },
      { name: "locale", type: "string", required: true },
    ];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unbound-input" });
  });

  it("refuses a document that names no 404, because a miss needs a code", () => {
    const raw = draft();
    raw.endpoint.useCase.errors = [{ code: "VALIDATION_FAILED", status: 400 }];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "missing-not-found-error" });
  });

  it("refuses two 404 codes, because the miss would be ambiguous", () => {
    const raw = draft();
    raw.endpoint.useCase.errors = [
      { code: "PRODUCT_NOT_FOUND", status: 404 },
      { code: "PRODUCT_RETIRED", status: 404 },
    ];

    expect(viewOf(raw)).toMatchObject({
      ok: false,
      refusal: "ambiguous-not-found-error",
      message: expect.stringContaining("PRODUCT_RETIRED"),
    });
  });

  it("refuses an output that is not one resource", () => {
    const raw = draft();
    raw.endpoint.useCase.output = { kind: "fields", fields: [{ name: "name", type: "string" }] };

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unsupported-output" });
  });

  it("refuses a numeric identifier, which a path arrives as a string", () => {
    const raw = draft();
    raw.endpoint.resource.identifier = "id";
    raw.endpoint.resource.fields[0] = { name: "id", type: "number", required: true };
    raw.endpoint.request = [{ source: "path", name: "id", target: "id" }];
    raw.endpoint.useCase.input = [{ name: "id", type: "number", required: true }];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "unsupported-identifier" });
  });

  it("accepts the shipped example through the loader, gates included", () => {
    expect(load().endpoint.operationId).toBe("getProduct");
  });

  it("emits a create route that takes the body and no path parameter", () => {
    const built = viewOf(draft("create-product.endpoint.json"));
    if (!built.ok) {
      throw new Error(`the document was refused: ${built.refusal}: ${built.message}`);
    }

    expect(built.view.pattern).toBe("resource-create");
    expect(built.view.createsResource).toBe(true);
    // No record is named yet, so the controller keeps neither the parameter nor the
    // decorator that describes it.
    expect(built.view.hasPathParam).toBe(false);
    expect(built.view.nestImports).toBe("Controller, Post, Body");
    expect(built.view.swaggerImports).not.toContain("ApiParam");
    // The generated fields are assigned by the use case, in the entity's own order.
    expect(built.view.createAssignments).toEqual([
      "uid: randomUUID(),",
      "createdAt: new Date().toISOString(),",
    ]);
    expect(built.view.createGeneratedFields).toEqual(["uid", "createdAt"]);
    expect(built.view.createImportsRandom).toBe(true);
    // The body is the writable projection: the generated fields are not in it.
    expect(built.view.zodFields.map((field) => field.name)).toEqual(["sku", "name", "active"]);
    expect(built.view.bodySample).toBe('{ sku: "updated-sku", name: "updated-name", active: false }');
    expect(built.view.incompleteSample).toBe('{ sku: "updated-sku", name: "updated-name" }');
    expect(built.view.conflictField).toBe("sku");
    expect(built.view.conflictCode).toBe("PRODUCT_SKU_TAKEN");
    expect(built.view.conflictClass).toBe("ProductSkuTakenError");
    expect(built.view.conflictStatus).toBe(409);
  });

  it("refuses a created record whose required field nothing fills", () => {
    const raw = draft("create-product.endpoint.json");
    // Neither an input nor a binding: the field is required by the entity and
    // nothing supplies it, which the unbound-input check cannot see.
    raw.endpoint.useCase.input = raw.endpoint.useCase.input.filter(
      (input: { name: string }) => input.name !== "active",
    );
    raw.endpoint.request = raw.endpoint.request.filter(
      (binding: { target: string }) => binding.target !== "active",
    );

    expect(viewOf(raw)).toMatchObject({
      ok: false,
      refusal: "incomplete-create-body",
      message: expect.stringContaining("active"),
    });
  });

  it("refuses a body binding that would write a generated field", () => {
    const raw = draft("create-product.endpoint.json");
    raw.endpoint.request = [...raw.endpoint.request, { source: "body", name: "uid", target: "uid" }];

    expect(viewOf(raw)).toMatchObject({
      ok: false,
      refusal: "unsupported-binding",
      message: expect.stringContaining("uid"),
    });
  });

  it("refuses a generated field this build cannot assign", () => {
    const raw = draft("create-product.endpoint.json");
    raw.endpoint.resource.fields[4] = { name: "createdAt", type: "number", required: true, generated: true, readonly: true };

    expect(viewOf(raw)).toMatchObject({
      ok: false,
      refusal: "unsupported-generated-field",
      message: expect.stringContaining("createdAt"),
    });
  });

  it("refuses a unique field with no declared status to answer a duplicate", () => {
    const raw = draft("create-product.endpoint.json");
    raw.endpoint.useCase.errors = [{ code: "VALIDATION_FAILED", status: 400 }];
    raw.endpoint.responses = [{ status: 201, body: "resource" }, { status: 400, body: "none", error: "VALIDATION_FAILED" }];

    expect(viewOf(raw)).toMatchObject({
      ok: false,
      refusal: "missing-conflict-error",
      message: expect.stringContaining("sku"),
    });
  });

  it("refuses two unique fields, because one conflict answer would describe two things", () => {
    const raw = draft("create-product.endpoint.json");
    raw.endpoint.resource.fields[2] = { name: "name", type: "string", required: true, unique: true };

    expect(viewOf(raw)).toMatchObject({
      ok: false,
      refusal: "ambiguous-conflict-error",
      message: expect.stringContaining("name"),
    });
  });

  it("refuses a declared conflict on a resource with no unique field", () => {
    const raw = draft("create-product.endpoint.json");
    raw.endpoint.resource.fields[1] = { name: "sku", type: "string", required: true };

    expect(viewOf(raw)).toMatchObject({
      ok: false,
      refusal: "unexpected-conflict-error",
      message: expect.stringContaining("PRODUCT_SKU_TAKEN"),
    });
  });

  it("refuses a create route that declares a path parameter", () => {
    const raw = draft("create-product.endpoint.json");
    raw.endpoint.path = "/products/:uid";
    raw.endpoint.request = [{ source: "path", name: "uid", target: "uid" }, ...raw.endpoint.request];

    expect(viewOf(raw)).toMatchObject({ ok: false, refusal: "path-identifier-mismatch" });
  });

  it("refuses a create route that declares a 404 it could never answer", () => {
    const raw = draft("create-product.endpoint.json");
    raw.endpoint.useCase.errors = [
      ...raw.endpoint.useCase.errors,
      { code: "PRODUCT_NOT_FOUND", status: 404 },
    ];

    expect(viewOf(raw)).toMatchObject({
      ok: false,
      refusal: "unexpected-not-found-error",
      message: expect.stringContaining("PRODUCT_NOT_FOUND"),
    });
  });
});
