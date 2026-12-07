import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { runInit } from "../../src/init/run.js";

const goldenRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../golden/init");
const updating = process.env.UPDATE_GOLDEN === "1";

const answers = { name: "product-api", versionHeader: "X-API-Version" };

async function generate(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "dev-mcp-init-golden-"));
  const result = await runInit(answers, { dir });
  if (!result.ok) {
    throw new Error(`init refused the golden run: ${result.refusal}: ${result.message}`);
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

describe("init golden tree", () => {
  let generated: string;

  beforeAll(async () => {
    generated = await generate();
  });

  afterAll(async () => {
    await rm(generated, { recursive: true, force: true });
  });

  it("emits exactly the pinned file list", async () => {
    const emitted = await listFiles(generated);

    if (updating) {
      await rm(goldenRoot, { recursive: true, force: true });
      for (const file of emitted) {
        const target = join(goldenRoot, file);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, await readFile(join(generated, file), "utf8"), "utf8");
      }
    }

    expect(emitted).toEqual(await listFiles(goldenRoot));
  });

  it("matches the golden bytes file by file", async () => {
    const emitted = await listFiles(generated);

    for (const file of emitted) {
      const expected = await readFile(join(goldenRoot, file), "utf8");
      const actual = await readFile(join(generated, file), "utf8");
      expect({ file, contents: actual }).toEqual({ file, contents: expected });
    }
  });

  it("parameterises the project name and the version header", async () => {
    const dir = await mkdtemp(join(tmpdir(), "dev-mcp-init-params-"));
    const result = await runInit({ name: "order-api", versionHeader: "X-Order-Version" }, { dir });
    expect(result.ok).toBe(true);

    const manifest = await readFile(join(dir, "package.json"), "utf8");
    expect(JSON.parse(manifest).name).toBe("order-api");

    const constants = await readFile(join(dir, "src/version/version.constants.ts"), "utf8");
    expect(constants).toContain('"X-Order-Version"');
    expect(constants).not.toContain("X-API-Version");

    await rm(dir, { recursive: true, force: true });
  });
});
