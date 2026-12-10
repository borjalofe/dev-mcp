import { createHash } from "node:crypto";
import { chmod, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { EMITTED_PATHS } from "../../src/init/plan.js";
import { runInit } from "../../src/init/run.js";
import { GENERATED_HEADER, applyRegionEdits, markerEnd, markerStart, type RegionEdit } from "../../src/module/markers.js";
import { patchModule } from "../../src/module/patch.js";

const moduleBody = [
  `${GENERATED_HEADER}`,
  'import { Module } from "@nestjs/common";',
  "",
  "@Module({",
  "  controllers: [",
  `    ${markerStart("controllers")}`,
  `    ${markerEnd("controllers")}`,
  "  ],",
  "  providers: [",
  `    ${markerStart("providers")}`,
  "    {",
  "      provide: APP_GUARD,",
  "      useClass: VersionGuard,",
  "    },",
  `    ${markerEnd("providers")}`,
  "  ],",
  "})",
  "export class AppModule {}",
  "",
].join("\n");

const insertedProvider = ["{", "  provide: ProductRepository,", "  useClass: InMemoryProductRepository,", "},"];

let workspace: string;

beforeEach(async () => {
  workspace = await mkdtemp(join(tmpdir(), "dev-mcp-patch-"));
});

afterEach(async () => {
  await rm(workspace, { recursive: true, force: true });
});

async function writeModule(contents: string, name = "app.module.ts"): Promise<string> {
  const path = join(workspace, name);
  await writeFile(path, contents, "utf8");
  return path;
}

describe("patchModule refusals", () => {
  it("refuses a module without the markers and names the expected ones", async () => {
    const unmarked = moduleBody
      .split("\n")
      .filter((line) => !line.includes("// dev-mcp:"))
      .join("\n");
    const path = await writeModule(unmarked);

    expect(unmarked.startsWith(GENERATED_HEADER)).toBe(true);

    const result = await patchModule({ path, region: "providers", lines: insertedProvider });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected a refusal");
    }
    expect(result.refusal).toBe("markers-missing");
    expect(result.message).toContain(markerStart("providers"));
    expect(result.message).toContain(markerEnd("providers"));
    expect(await readFile(path, "utf8")).toBe(unmarked);
    expect(await readdir(workspace)).toEqual(["app.module.ts"]);
  });

  it("refuses a file this tool did not generate and leaves it byte identical", async () => {
    const foreign = moduleBody.replace(`${GENERATED_HEADER}\n`, "");
    const path = await writeModule(foreign);

    const result = await patchModule({ path, region: "providers", lines: insertedProvider });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected a refusal");
    }
    expect(result.refusal).toBe("not-generated");
    expect(await readFile(path, "utf8")).toBe(foreign);
    expect(await readdir(workspace)).toEqual(["app.module.ts"]);
  });

  it("leaves the module untouched when the write itself fails", async () => {
    const path = await writeModule(moduleBody);
    const before = createHash("sha256").update(await readFile(path)).digest("hex");
    const isRoot = typeof process.getuid === "function" && process.getuid() === 0;

    await chmod(workspace, 0o555);
    try {
      const attempt = patchModule({ path, region: "providers", lines: insertedProvider });
      if (isRoot) {
        await expect(attempt).resolves.toMatchObject({ ok: true });
        return;
      }
      await expect(attempt).rejects.toThrow();
    } finally {
      await chmod(workspace, 0o755);
    }

    const after = createHash("sha256").update(await readFile(path)).digest("hex");
    expect(after).toBe(before);
    expect(await readdir(workspace)).toEqual(["app.module.ts"]);
  });

  it("refuses a module file that does not exist", async () => {
    const path = join(workspace, "missing.module.ts");

    const result = await patchModule({ path, region: "providers", lines: insertedProvider });

    expect(result.ok).toBe(false);
    if (result.ok) {
      throw new Error("expected a refusal");
    }
    expect(result.refusal).toBe("module-not-found");
    expect(result.message).toContain("missing.module.ts");
    expect(await readdir(workspace)).toEqual([]);
  });
});

describe("patchModule insertion", () => {
  it("inserts the lines inside the providers region", async () => {
    const path = await writeModule(moduleBody);

    const result = await patchModule({ path, region: "providers", lines: insertedProvider });

    expect(result).toMatchObject({ ok: true, changed: true });
    const patched = await readFile(path, "utf8");
    expect(patched).toContain(
      [
        `    ${markerStart("providers")}`,
        "    {",
        "      provide: APP_GUARD,",
        "      useClass: VersionGuard,",
        "    },",
        "    {",
        "      provide: ProductRepository,",
        "      useClass: InMemoryProductRepository,",
        "    },",
        `    ${markerEnd("providers")}`,
      ].join("\n"),
    );
    expect(patched.split(markerStart("providers"))).toHaveLength(2);
  });

  it("inserts controllers into their own region", async () => {
    const path = await writeModule(moduleBody);

    const result = await patchModule({
      path,
      region: "controllers",
      lines: ["ProductController,"],
    });

    expect(result).toMatchObject({ ok: true, changed: true });
    const patched = await readFile(path, "utf8");
    expect(patched).toContain(
      [`    ${markerStart("controllers")}`, "    ProductController,", `    ${markerEnd("controllers")}`].join("\n"),
    );
    expect(patched).toContain(`    ${markerStart("providers")}\n    {`);
  });

  it("inserts a block that differs from an existing entry in one line, and skips an identical one", async () => {
    const withEntry = moduleBody.replace(
      `    ${markerStart("providers")}`,
      [
        `    ${markerStart("providers")}`,
        "    {",
        "      provide: ProductRepository,",
        "      useClass: PrismaProductRepository,",
        "    },",
      ].join("\n"),
    );
    const path = await writeModule(withEntry);

    const identical = await patchModule({ path, region: "providers", lines: insertedProvider });
    expect(identical).toMatchObject({ ok: true, changed: true });

    const twice = await patchModule({ path, region: "providers", lines: insertedProvider });
    expect(twice).toMatchObject({ ok: true, changed: false });

    const patched = await readFile(path, "utf8");
    expect(patched).toContain("useClass: PrismaProductRepository,");
    expect(patched).toContain("useClass: InMemoryProductRepository,");
    expect(patched.split("provide: ProductRepository,")).toHaveLength(3);
  });

  it("patches once and stays idempotent on a second identical run", async () => {
    const path = await writeModule(moduleBody);

    const first = await patchModule({ path, region: "providers", lines: insertedProvider });
    const afterFirst = await readFile(path, "utf8");
    const second = await patchModule({ path, region: "providers", lines: insertedProvider });
    const afterSecond = await readFile(path, "utf8");

    expect(first).toMatchObject({ ok: true, changed: true });
    expect(second).toMatchObject({ ok: true, changed: false });
    expect(afterSecond).toBe(afterFirst);
    expect(afterSecond.split("provide: ProductRepository,")).toHaveLength(2);
    expect(await readdir(workspace)).toEqual(["app.module.ts"]);
  });
});

describe("applyRegionEdits", () => {
  const controllers: RegionEdit = { region: "controllers", lines: ["ProductController,"] };
  const providers: RegionEdit = { region: "providers", lines: insertedProvider };

  it("reports the entries the text does not hold yet, and the text it would produce", () => {
    const applied = applyRegionEdits(moduleBody, [controllers, providers]);

    expect(applied.ok).toBe(true);
    if (!applied.ok) {
      return;
    }
    expect(applied.changed).toBe(true);
    expect(applied.inserted).toEqual([controllers, providers]);
    expect(applied.text).toContain(`    ${markerStart("controllers")}\n    ProductController,`);
  });

  it("leaves an entry the file already holds out of the report", () => {
    const once = applyRegionEdits(moduleBody, [controllers, providers]);
    expect(once.ok).toBe(true);
    if (!once.ok) {
      return;
    }

    const again = applyRegionEdits(once.text, [controllers, providers]);

    expect(again.ok).toBe(true);
    if (!again.ok) {
      return;
    }
    expect(again.changed).toBe(false);
    expect(again.inserted).toEqual([]);
    expect(again.text).toBe(once.text);
  });

  it("names the region whose markers are missing instead of reporting a change", () => {
    const applied = applyRegionEdits(`export class AppModule {}\n`, [providers]);

    expect(applied.ok).toBe(false);
    if (applied.ok) {
      return;
    }
    expect(applied.region).toBe("providers");
    expect(applied.missing).toEqual([markerStart("providers"), markerEnd("providers")]);
  });
});

describe("the emitted module", () => {
  it("carries the generated header and both marker regions", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dev-mcp-patch-init-"));
    try {
      const init = await runInit({ name: "product-api", versionHeader: "X-API-Version" }, { dir });
      expect(init.ok).toBe(true);

      const emitted = await readFile(join(dir, "src/app.module.ts"), "utf8");
      expect(emitted.startsWith(GENERATED_HEADER)).toBe(true);
      expect(emitted).toContain(markerStart("providers"));
      expect(emitted).toContain(markerEnd("providers"));

      await mkdir(join(dir, "touched"), { recursive: true });
      const patched = await patchModule({
        path: join(dir, "src/app.module.ts"),
        region: "providers",
        lines: insertedProvider,
      });
      expect(patched).toMatchObject({ ok: true, changed: true });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("ends every emitted TypeScript file with a newline", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dev-mcp-patch-newline-"));
    try {
      const init = await runInit({ name: "product-api", versionHeader: "X-API-Version" }, { dir });
      expect(init.ok).toBe(true);

      const emitted = EMITTED_PATHS.filter((path) => path.endsWith(".ts"));
      expect(emitted.length).toBeGreaterThan(0);
      for (const relative of emitted) {
        const contents = await readFile(join(dir, relative), "utf8");
        expect({ file: relative, endsWithNewline: contents.endsWith("\n") }).toEqual({
          file: relative,
          endsWithNewline: true,
        });
      }
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
