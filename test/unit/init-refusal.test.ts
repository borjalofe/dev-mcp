import { mkdir, mkdtemp, readdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { runInit } from "../../src/init/run.js";

async function emptyWorkspace(): Promise<string> {
  return mkdtemp(join(tmpdir(), "dev-mcp-init-refusal-"));
}

const answers = { name: "product-api", versionHeader: "X-API-Version" };

async function entries(dir: string): Promise<string[]> {
  return (await readdir(dir, { recursive: true })).sort();
}

describe("init refusals", () => {
  it("refuses a destination that already holds a file and writes nothing", async () => {
    const dir = await emptyWorkspace();
    await writeFile(join(dir, "notes.txt"), "mine\n", "utf8");

    const result = await runInit(answers, { dir });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ refusal: "destination-not-empty" });
    expect(await entries(dir)).toEqual(["notes.txt"]);
  });

  it("refuses a destination that already holds a package.json and writes nothing", async () => {
    const dir = await emptyWorkspace();
    await writeFile(join(dir, "package.json"), "{}\n", "utf8");

    const result = await runInit(answers, { dir });

    expect(result.ok).toBe(false);
    expect(result).toMatchObject({ refusal: "package-json-exists" });
    expect(await entries(dir)).toEqual(["package.json"]);
  });

  it("accepts a destination whose only entry is git metadata", async () => {
    const dir = await emptyWorkspace();
    await mkdir(join(dir, ".git", "objects"), { recursive: true });
    await writeFile(join(dir, ".git", "HEAD"), "ref: refs/heads/main\n", "utf8");

    const result = await runInit(answers, { dir });

    expect(result.ok).toBe(true);
    expect(await entries(join(dir, "src"))).toContain("main.ts");
  });

  it("creates a destination that does not exist yet", async () => {
    const parent = await emptyWorkspace();
    const dir = join(parent, "product-api");

    const result = await runInit(answers, { dir });

    expect(result.ok).toBe(true);
    expect(await entries(dir)).toContain("package.json");
  });

  it("reports every written path so the caller can print the file list", async () => {
    const dir = await emptyWorkspace();

    const result = await runInit(answers, { dir });

    expect(result.ok).toBe(true);
    const written = result.ok ? result.written : [];
    expect(written.length).toBeGreaterThan(10);
    expect(written).toContain("src/main.ts");
    expect(written).toContain("package.json");
    expect(written).toEqual([...written].sort());
  });
});
