import { readFileSync } from "node:fs";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { resolve, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import type { EndpointDocument } from "../../src/contract/document.js";
import { loadEndpointDocument } from "../../src/contract/load.js";
import { runInit } from "../../src/init/run.js";
import { runAddEndpoint } from "../../src/endpoint/run.js";

const examples = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/proposals/examples/v1");

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function draft(name = "get-product.endpoint.json"): Record<string, any> {
  return JSON.parse(readFileSync(resolve(examples, name), "utf8")) as Record<string, any>;
}

function example(name?: string): EndpointDocument {
  const loaded = loadEndpointDocument(readFileSync(resolve(examples, name ?? "get-product.endpoint.json"), "utf8"));
  if (!loaded.ok) {
    throw new Error(`the shipped example is not a valid document: ${JSON.stringify(loaded.violations)}`);
  }
  return loaded.document;
}

/**
 * The same resource and the same use case, reached by a second path. Only the
 * operation changes, which is the case that tells the HTTP surface and the domain
 * operation apart.
 */
function sameUseCaseEndpoint(): EndpointDocument {
  const raw = draft();
  raw.endpoint.operationId = "getProductDetails";
  raw.endpoint.path = "/products/:uid/details";
  return raw as unknown as EndpointDocument;
}

/** The same resource, read by a second route: the shape that shares a module. */
function secondEndpoint(): EndpointDocument {
  const raw = draft();
  raw.endpoint.operationId = "getProductDetails";
  raw.endpoint.path = "/products/:uid/details";
  raw.endpoint.useCase.name = "getProductDetails";
  return raw as unknown as EndpointDocument;
}

async function project(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dev-mcp-emit-"));
  const created = await runInit({ name: "product-api", versionHeader: "X-API-Version" }, { dir });
  if (!created.ok) {
    throw new Error(`init refused: ${created.refusal}: ${created.message}`);
  }
  return dir;
}

async function listFiles(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => resolve(entry.parentPath, entry.name).slice(root.length + 1))
    .sort();
}

describe("add endpoint", () => {
  const created: string[] = [];

  afterAll(async () => {
    for (const dir of created) {
      await rm(dir, { recursive: true, force: true });
    }
  });

  async function freshProject(): Promise<string> {
    const dir = await project();
    created.push(dir);
    return dir;
  }

  it("writes the planned files and registers the module once", async () => {
    const dir = await freshProject();

    const result = await runAddEndpoint(example(), { dir });

    expect(result).toMatchObject({
      ok: true,
      patched: ["src/common/errors/error-status.ts", "src/app.module.ts"],
      unchanged: [],
    });
    if (!result.ok) {
      throw new Error(result.message);
    }
    expect(result.written).toEqual([
      "src/products/adapters/in-memory-product.repository.ts",
      "src/products/domain/product.entity.ts",
      "src/products/dto/get-product.dto.ts",
      "src/products/get-product.controller.ts",
      "src/products/get-product.errors.ts",
      "src/products/ports/product.repository.ts",
      "src/products/products.module.ts",
      "src/products/use-cases/get-product.use-case.ts",
      "test/get-product.e2e-spec.ts",
    ]);

    const status = await readFile(join(dir, "src/common/errors/error-status.ts"), "utf8");
    const statusLines = status.split("\n");
    expect(statusLines.filter((line) => line.includes("PRODUCT_NOT_FOUND: 404,"))).toEqual([
      "  PRODUCT_NOT_FOUND: 404,",
    ]);
    // Already a framework code in every generated project: adding a second copy
    // of the key would not compile.
    expect(statusLines.filter((line) => line.includes("VALIDATION_FAILED: 400,"))).toHaveLength(1);

    const projectModule = await readFile(join(dir, "src/app.module.ts"), "utf8");
    expect(projectModule).toContain('import { ProductsModule } from "./products/products.module.js";');
    expect(projectModule).toContain("    ProductsModule,");

    const module = await readFile(join(dir, "src/products/products.module.ts"), "utf8");
    expect(module).toContain('import { PRODUCT_REPOSITORY } from "./ports/product.repository.js";');
    expect(module).toContain("    GetProductController,");
    expect(module).toContain("    { provide: PRODUCT_REPOSITORY, useClass: InMemoryProductRepository },");
    expect(module).toContain("    GetProductUseCase,");
  });

  it("leaves no template placeholder in any file it writes", async () => {
    const dir = await freshProject();
    const result = await runAddEndpoint(example(), { dir });
    if (!result.ok) {
      throw new Error(result.message);
    }

    for (const file of result.written) {
      const text = await readFile(join(dir, file), "utf8");
      expect({ file, braces: text.includes("{{") }).toEqual({ file, braces: false });
    }
  });

  it("writes code, not escaped HTML: quotes and type syntax survive the template", async () => {
    const dir = await freshProject();
    await runAddEndpoint(example(), { dir });

    const dto = await readFile(join(dir, "src/products/dto/get-product.dto.ts"), "utf8");
    expect(dto).toContain('import { ValidationFailedError } from "../get-product.errors.js";');
    expect(dto).toContain("uid: z.uuid(),");
    expect(dto).not.toContain("&quot;");
    expect(dto).not.toContain("&#x27;");
  });

  it("writes the request parsing, the route and the version header into the controller", async () => {
    const dir = await freshProject();
    await runAddEndpoint(example(), { dir });

    const controller = await readFile(join(dir, "src/products/get-product.controller.ts"), "utf8");
    expect(controller).toContain("execute(parseGetProductRequest(params));\n  }");
    expect(controller).toContain('@Get("/products/:uid")');
    expect(controller).toContain('@ApiParam({ name: "uid", type: String })');
    expect(controller).toContain('name: "X-API-Version",');
    expect(controller).toContain("return this.useCase.execute(parseGetProductRequest(params));");
  });

  it("is a no-op the second time: nothing written, nothing patched", async () => {
    const dir = await freshProject();
    await runAddEndpoint(example(), { dir });
    const before = await listFiles(dir);

    const second = await runAddEndpoint(example(), { dir });

    expect(second).toMatchObject({ ok: true, written: [], patched: [] });
    if (!second.ok) {
      throw new Error(second.message);
    }
    // Eight endpoint files plus the two project files the run re-probed. The
    // status map is not patched again: its codes are registered by now.
    expect(second.unchanged).toHaveLength(10);
    expect(await listFiles(dir)).toEqual(before);
  });

  it("keeps one import and one provider per symbol when a second route shares the module", async () => {
    const dir = await freshProject();
    await runAddEndpoint(example(), { dir });

    const second = await runAddEndpoint(secondEndpoint(), { dir });
    expect(second).toMatchObject({ ok: true, patched: ["src/products/products.module.ts"] });

    const module = await readFile(join(dir, "src/products/products.module.ts"), "utf8");
    const count = (needle: string): number => module.split("\n").filter((line) => line.includes(needle)).length;

    expect(count('import { PRODUCT_REPOSITORY } from "./ports/product.repository.js";')).toBe(1);
    expect(count("import { InMemoryProductRepository }")).toBe(1);
    expect(count("{ provide: PRODUCT_REPOSITORY, useClass: InMemoryProductRepository },")).toBe(1);
    expect(count("GetProductDetailsController,")).toBe(1);
    expect(count("GetProductDetailsUseCase,")).toBe(1);

    const projectModule = await readFile(join(dir, "src/app.module.ts"), "utf8");
    expect(projectModule.split("\n").filter((line) => line.includes("import { ProductsModule }")).length).toBe(1);
    expect(projectModule.split("\n").filter((line) => line.trim() === "ProductsModule,").length).toBe(1);
  });

  it("keeps two routes that share a use case distinct, so the module still compiles", async () => {
    const dir = await freshProject();
    await runAddEndpoint(example(), { dir });

    const second = await runAddEndpoint(sameUseCaseEndpoint(), { dir });
    expect(second).toMatchObject({
      ok: true,
      patched: ["src/products/products.module.ts"],
      written: [
        "src/products/dto/get-product-details.dto.ts",
        "src/products/get-product-details.controller.ts",
        "test/get-product-details.e2e-spec.ts",
      ],
    });

    // A second controller with the first one's class name would be a duplicate
    // identifier, and the registration would dedupe into a route that answers
    // nothing, so the class follows the operation.
    const controller = await readFile(join(dir, "src/products/get-product-details.controller.ts"), "utf8");
    expect(controller).toContain("export class GetProductDetailsController");
    expect(controller).toContain('import { GetProductUseCase } from "./use-cases/get-product.use-case.js";');
    expect(controller).toContain('"/products/:uid/details"');

    const dto = await readFile(join(dir, "src/products/dto/get-product-details.dto.ts"), "utf8");
    expect(dto).toContain('import type { GetProductInput } from "../use-cases/get-product.use-case.js";');

    const module = await readFile(join(dir, "src/products/products.module.ts"), "utf8");
    const lines = module.split("\n");
    expect(lines.filter((line) => line.includes("GetProductController,")).length).toBe(1);
    expect(lines.filter((line) => line.includes("GetProductDetailsController,")).length).toBe(1);
    expect(lines.filter((line) => line.includes("get-product.controller.js")).length).toBe(1);
    expect(lines.filter((line) => line.includes("get-product-details.controller.js")).length).toBe(1);
    expect(lines.filter((line) => line.includes("GetProductUseCase,")).length).toBe(1);
    expect(lines.filter((line) => line.includes("get-product.use-case.js")).length).toBe(1);
  });

  it("writes a field-update endpoint beside the read endpoint on the same resource", async () => {
    const dir = await freshProject();
    await runAddEndpoint(example(), { dir });

    const update = await runAddEndpoint(example("set-product-active.endpoint.json"), { dir });
    expect(update).toEqual({
      ok: true,
      // The resource's own files come out identical for both patterns, so the
      // second endpoint finds them already written and only adds its own route.
      patched: ["src/products/products.module.ts"],
      unchanged: [
        "src/app.module.ts",
        "src/products/adapters/in-memory-product.repository.ts",
        "src/products/domain/product.entity.ts",
        "src/products/ports/product.repository.ts",
      ],
      written: [
        "src/products/dto/set-product-active.dto.ts",
        "src/products/set-product-active.controller.ts",
        "src/products/set-product-active.errors.ts",
        "src/products/use-cases/set-product-active.use-case.ts",
        "test/set-product-active.e2e-spec.ts",
      ],
    });

    const controller = await readFile(join(dir, "src/products/set-product-active.controller.ts"), "utf8");
    expect(controller).toContain("@Patch(\"/products/:uid/active\")");
    expect(controller).toContain("@Body() body: Record<string, unknown>,");

    const dto = await readFile(join(dir, "src/products/dto/set-product-active.dto.ts"), "utf8");
    expect(dto).toContain("active: z.boolean(),");
    expect(dto).toContain("uid: z.uuid(),");

    const useCase = await readFile(join(dir, "src/products/use-cases/set-product-active.use-case.ts"), "utf8");
    expect(useCase).toContain("const saved = await this.port.save({");
    expect(useCase).toContain("active: input.active,");
    expect(useCase).toContain("throw new ProductNotFoundError([input.uid]);");

    // The read route keeps working after the update exists: its module entry is
    // untouched and the shared port gained the write the update needs.
    const port = await readFile(join(dir, "src/products/ports/product.repository.ts"), "utf8");
    expect(port).toContain("save(record: Product): Promise<Product>;");
    const module = await readFile(join(dir, "src/products/products.module.ts"), "utf8");
    expect(module.split("\n").filter((line) => line.includes("GetProductController,")).length).toBe(1);
    expect(module.split("\n").filter((line) => line.includes("SetProductActiveController,")).length).toBe(1);

    // The e2e is the only place the pattern's behaviour is stated as data the
    // generated project can check, so the three claims it makes are pinned here:
    // the update answers the new value, and the two rejected requests leave the
    // stored record exactly as the seed wrote it.
    const e2e = await readFile(join(dir, "test/set-product-active.e2e-spec.ts"), "utf8");
    expect(e2e).toContain("const update = { active: false };");
    expect(e2e).toContain("expect(response.body).toEqual({ ...stored, ...update });");
    expect(e2e.split("toEqual(stored);").length).toBe(3);
    expect(e2e).toContain("adapter.seed(stored);");
  });

  it("refuses a pattern it has no emitter for and writes nothing", async () => {
    const dir = await freshProject();
    const before = await listFiles(dir);

    const raw = draft();
    raw.endpoint.useCase.pattern = "siren-list";

    const result = await runAddEndpoint(raw as unknown as EndpointDocument, { dir });

    expect(result).toMatchObject({ ok: false, refusal: "unsupported-pattern" });
    expect(await listFiles(dir)).toEqual(before);
  });

  it("emits a collection route whose page, search, order and filter live behind the port", async () => {
    const dir = await freshProject();

    const result = await runAddEndpoint(example("list-products.endpoint.json"), { dir });

    expect(result).toMatchObject({ ok: true });

    // The DTO is the only place the grammar is spelled out: a filter key carries a
    // dot, so it is a quoted object key, and the order is an enum of the fields.
    const dto = await readFile(join(dir, "src/products/dto/list-products.dto.ts"), "utf8");
    expect(dto).toContain('"filter.active": ');
    expect(dto).toContain('active: parsed.data["filter.active"],');
    expect(dto).toContain('"sku:desc"');
    expect(dto).toContain('sort: parsed.data.sort,');

    const controller = await readFile(join(dir, "src/products/list-products.controller.ts"), "utf8");
    expect(controller).toContain("@Query() query: Record<string, string | undefined>,");
    expect(controller).toContain("Promise<Container<Product>>");
    expect(controller).not.toContain("@ApiParam");
    // One blank line before the closing brace is what a template block that is not
    // closed on its own line leaves behind.
    expect(controller).toContain("execute(parseListProductsRequest(query));\n  }");

    const useCase = await readFile(join(dir, "src/products/use-cases/list-products.use-case.ts"), "utf8");
    expect(useCase).toContain("resolvePagination(requested, 0)");
    expect(useCase).toContain("pagination: resolvePagination(requested, total)");

    const port = await readFile(join(dir, "src/products/ports/product.repository.ts"), "utf8");
    expect(port).toContain("page(query: PageQuery): Promise<PageResult<Product>>;");

    // The e2e states the behaviour the issue is measured on: the bounds are
    // refused, and the requests that fail leave both records as the seed wrote them.
    const e2e = await readFile(join(dir, "test/list-products.e2e-spec.ts"), "utf8");
    expect(e2e).toContain("?page=0");
    expect(e2e).toContain("?pageSize=101");
    expect(e2e).toContain("?sort=uid:sideways");
    expect(e2e).toContain("?filter.uid=6f1b6b1e-9a1e-4b1e-8a1b-000000000001");
    expect(e2e).toContain("UNSUPPORTED_API_VERSION");
  });

  it("emits a create route that assigns the generated fields and answers the declared conflict", async () => {
    const dir = await freshProject();

    const result = await runAddEndpoint(example("create-product.endpoint.json"), { dir });

    expect(result).toMatchObject({ ok: true });

    // The route names no record yet, so the parameter and its decorator are absent
    // while the body is the only thing it reads.
    const controller = await readFile(join(dir, "src/products/create-product.controller.ts"), "utf8");
    expect(controller).toContain('@Post("/products")');
    expect(controller).toContain("@Body() body: Record<string, unknown>");
    expect(controller).toContain("execute(parseCreateProductRequest(body));");
    expect(controller).not.toContain("@Param");
    expect(controller).not.toContain("ApiParam");
    expect(controller).toContain("Promise<Product>");

    // The use case is where the generated fields and the unique rule live: they are
    // the two things a create has that the other patterns do not.
    const useCase = await readFile(join(dir, "src/products/use-cases/create-product.use-case.ts"), "utf8");
    expect(useCase).toContain('import { randomUUID } from "node:crypto";');
    expect(useCase).toContain("uid: randomUUID(),");
    expect(useCase).toContain("createdAt: new Date().toISOString(),");
    expect(useCase).toContain("filter: { sku: input.sku },");
    expect(useCase).toContain("throw new ProductSkuTakenError([input.sku]);");

    // The DTO carries the writable projection, so the generated identifier is not a
    // field a client could set.
    const dto = await readFile(join(dir, "src/products/dto/create-product.dto.ts"), "utf8");
    expect(dto).toContain("sku:");
    expect(dto).toContain("active:");
    expect(dto).not.toContain("uid:");

    // The declared code is not a framework code, so the marker edit registers it.
    const status = await readFile(join(dir, "src/common/errors/error-status.ts"), "utf8");
    expect(status.split("\n").filter((line) => line.includes("PRODUCT_SKU_TAKEN: 409,"))).toEqual([
      "  PRODUCT_SKU_TAKEN: 409,",
    ]);

    // The e2e states what the issue is measured on: 201 with the generated fields,
    // and every rejected request leaves the stored collection where it was.
    const e2e = await readFile(join(dir, "test/create-product.e2e-spec.ts"), "utf8");
    expect(e2e).toContain("expect(response.status).toBe(201);");
    expect(e2e).toContain('code: "PRODUCT_SKU_TAKEN",');
    expect(e2e.split("expect(await countStored()).toBe(before);").length).toBe(4);
  });

  it("refuses a directory that is not a generated project", async () => {
    const empty = await mkdtemp(join(tmpdir(), "dev-mcp-empty-"));
    created.push(empty);

    expect(await runAddEndpoint(example(), { dir: empty })).toMatchObject({
      ok: false,
      refusal: "not-a-project",
    });
  });

  it("refuses a project module this generator did not write", async () => {
    const dir = await freshProject();
    const path = join(dir, "src/app.module.ts");
    const text = await readFile(path, "utf8");
    await writeFile(path, text.replace("// Generated by dev-mcp", "// Edited by hand"), "utf8");

    expect(await runAddEndpoint(example(), { dir })).toMatchObject({
      ok: false,
      refusal: "not-generated",
    });
  });

  it("refuses to overwrite a generated file another endpoint owns", async () => {
    const dir = await freshProject();
    await runAddEndpoint(example(), { dir });
    const path = join(dir, "src/products/get-product.controller.ts");
    const text = await readFile(path, "utf8");
    await writeFile(path, `${text}// edited\n`, "utf8");

    const result = await runAddEndpoint(example(), { dir });

    expect(result).toMatchObject({ ok: false, refusal: "file-conflict" });
    if (result.ok) {
      throw new Error("expected a refusal");
    }
    expect(result.message).toContain("src/products/get-product.controller.ts");
    expect(await readFile(path, "utf8")).toBe(`${text}// edited\n`);
  });

  it("refuses a document whose version the project does not serve", async () => {
    const dir = await freshProject();
    const document = example();
    const other = {
      ...document,
      project: { ...document.project, api: { ...document.project.api, supportedVersions: ["2"] } },
    };

    expect(await runAddEndpoint(other, { dir })).toMatchObject({
      ok: false,
      refusal: "unsupported-version",
    });
  });

  it("refuses a document whose header the project does not require", async () => {
    const dir = await freshProject();
    const document = example();
    const other = {
      ...document,
      project: { ...document.project, api: { ...document.project.api, versionHeader: "API-Version" } },
    };

    expect(await runAddEndpoint(other, { dir })).toMatchObject({
      ok: false,
      refusal: "version-header-mismatch",
    });
  });
});
