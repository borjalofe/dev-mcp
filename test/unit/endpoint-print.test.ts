import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import type { EndpointDocument } from "../../src/contract/document.js";
import { loadEndpointDocument } from "../../src/contract/load.js";
import { printEndpointPlan } from "../../src/endpoint/print.js";
import { runAddEndpoint } from "../../src/endpoint/run.js";
import { runInit } from "../../src/init/run.js";

const examples = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/proposals/examples/v1");

function example(name = "get-product.endpoint.json"): EndpointDocument {
  const loaded = loadEndpointDocument(readFileSync(resolve(examples, name), "utf8"));
  if (!loaded.ok) {
    throw new Error(`the shipped example is not a valid document: ${JSON.stringify(loaded.violations)}`);
  }
  return loaded.document;
}

async function project(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dev-mcp-print-"));
  const created = await runInit({ name: "product-api", versionHeader: "X-API-Version" }, { dir });
  if (!created.ok) {
    throw new Error(`init refused: ${created.refusal}: ${created.message}`);
  }
  return dir;
}

/** Every file under the project with the hash of its bytes, so a write cannot hide. */
async function snapshot(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => resolve(entry.parentPath, entry.name).slice(root.length + 1))
    .sort();

  const lines: string[] = [];
  for (const file of files) {
    const digest = createHash("sha256").update(await readFile(join(root, file))).digest("hex");
    lines.push(`${file} ${digest}`);
  }
  return lines;
}

/** The path a detail line names, or undefined for a header or an insertion line. */
function pathOf(line: string): { verb: string; path: string } | undefined {
  const match = /^\s{2}(written|patched|unchanged) (.+)$/.exec(line);
  if (match === null) {
    return undefined;
  }
  return { verb: match[1] ?? "", path: match[2] ?? "" };
}

function pathsFor(lines: readonly string[], verb: string): string[] {
  return lines
    .map(pathOf)
    .filter((entry): entry is { verb: string; path: string } => entry !== undefined && entry.verb === verb)
    .map((entry) => entry.path);
}

describe("add endpoint --print", () => {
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

  it("names the files a real run then creates, patches and leaves alone", async () => {
    const dir = await freshProject();

    const printed = await printEndpointPlan(example(), { dir });
    expect(printed.ok).toBe(true);
    if (!printed.ok) {
      return;
    }

    const emitted = await runAddEndpoint(example(), { dir });
    expect(emitted.ok).toBe(true);
    if (!emitted.ok) {
      return;
    }

    expect(pathsFor(printed.lines, "written")).toEqual([...emitted.written].sort());
    expect(pathsFor(printed.lines, "patched").sort()).toEqual([...emitted.patched].sort());
    expect(pathsFor(printed.lines, "unchanged")).toEqual([...emitted.unchanged].sort());
  });

  it("is stable across runs", async () => {
    const dir = await freshProject();

    const first = await printEndpointPlan(example(), { dir });
    const second = await printEndpointPlan(example(), { dir });

    expect(first).toEqual(second);
  });

  it("leaves every byte of the project as it was", async () => {
    const dir = await freshProject();
    const before = await snapshot(dir);

    const printed = await printEndpointPlan(example(), { dir });
    expect(printed.ok).toBe(true);

    expect(await snapshot(dir)).toEqual(before);
  });

  it("shows the lines each patch would insert, and nothing else", async () => {
    const dir = await freshProject();

    const printed = await printEndpointPlan(example(), { dir });
    expect(printed.ok).toBe(true);
    if (!printed.ok) {
      return;
    }

    const moduleAt = printed.lines.findIndex(
      (line) => line.trim() === "patched src/app.module.ts",
    );
    expect(moduleAt).toBeGreaterThanOrEqual(0);

    const insertions: string[] = [];
    for (const line of printed.lines.slice(moduleAt + 1)) {
      if (!line.startsWith("    + ")) {
        break;
      }
      insertions.push(line.slice("    + ".length));
    }

    expect(insertions).toEqual([
      'import { ProductsModule } from "./products/products.module.js";',
      "ProductsModule,",
    ]);
  });

  it("reports an already emitted endpoint as nothing to do", async () => {
    const dir = await freshProject();
    expect((await runAddEndpoint(example(), { dir })).ok).toBe(true);

    const printed = await printEndpointPlan(example(), { dir });
    expect(printed.ok).toBe(true);
    if (!printed.ok) {
      return;
    }

    expect(pathsFor(printed.lines, "written")).toEqual([]);
    expect(pathsFor(printed.lines, "patched")).toEqual([]);
    expect(pathsFor(printed.lines, "unchanged").length).toBeGreaterThan(0);
  });

  it("refuses a directory that is not a generated project, as a real run does", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dev-mcp-print-not-a-project-"));
    created.push(dir);

    const printed = await printEndpointPlan(example(), { dir });
    const emitted = await runAddEndpoint(example(), { dir });

    expect(printed.ok).toBe(false);
    expect(emitted.ok).toBe(false);
    if (printed.ok || emitted.ok) {
      return;
    }
    expect(printed.refusal).toBe(emitted.refusal);
    expect(printed.message).toBe(emitted.message);
    expect(await snapshot(dir)).toEqual([]);
  });

  it("refuses a module this tool did not write, as a real run does", async () => {
    const dir = await freshProject();
    const modulePath = join(dir, "src/app.module.ts");
    await writeFile(modulePath, "// written by a human\n", "utf8");

    const printed = await printEndpointPlan(example(), { dir });
    const emitted = await runAddEndpoint(example(), { dir });

    expect(printed.ok).toBe(false);
    expect(emitted.ok).toBe(false);
    if (printed.ok || emitted.ok) {
      return;
    }
    expect(printed.refusal).toBe("not-generated");
    expect(printed.message).toBe(emitted.message);
  });

  it("refuses a file another endpoint owns, as a real run does", async () => {
    const dir = await freshProject();
    const emitted = await runAddEndpoint(example(), { dir });
    expect(emitted.ok).toBe(true);

    // Same document, same paths, different bytes: the generated entity no longer
    // matches, so the file belongs to a different endpoint and neither consumer
    // may overwrite it.
    const base = example();
    const changed: EndpointDocument = {
      ...base,
      endpoint: {
        ...base.endpoint,
        resource: {
          ...base.endpoint.resource,
          fields: base.endpoint.resource.fields.map((field, index) =>
            index === 1 ? { ...field, type: "number" as const } : field,
          ),
        },
      },
    };

    const before = await snapshot(dir);
    const printed = await printEndpointPlan(changed, { dir });
    const real = await runAddEndpoint(changed, { dir });

    expect(printed).toEqual(real);
    expect(printed.ok).toBe(false);
    if (printed.ok) {
      return;
    }
    expect(printed.refusal).toBe("file-conflict");
    expect(await snapshot(dir)).toEqual(before);
  });
});
