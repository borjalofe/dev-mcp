import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

import { loadEndpointDocument } from "../../src/contract/load.js";
import { runAddEndpoint } from "../../src/endpoint/run.js";
import { runInit } from "../../src/init/run.js";

const run = promisify(execFile);
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const examples = join(root, "docs/proposals/examples/v1");
const biome = join(root, "node_modules/.bin/biome");

const answers = { name: "product-api", versionHeader: "X-API-Version" };

/** The five documents the generated-project CI job adds to the scaffolded project. */
async function addCorpus(dir: string): Promise<void> {
  const names = [
    "get-product.endpoint.json",
    "set-product-active.endpoint.json",
    "list-products.endpoint.json",
    "create-product.endpoint.json",
  ];
  const details = JSON.parse(await readFile(join(examples, "get-product.endpoint.json"), "utf8")) as {
    endpoint: { operationId: string; path: string };
  };
  details.endpoint.operationId = "getProductDetails";
  details.endpoint.path = "/products/:uid/details";
  const detailsPath = join(dir, "details.endpoint.json");
  await writeFile(detailsPath, `${JSON.stringify(details, null, 2)}\n`, "utf8");

  for (const path of [...names.map((name) => join(examples, name)), detailsPath]) {
    const loaded = loadEndpointDocument(await readFile(path, "utf8"));
    if (!loaded.ok) {
      throw new Error(`${path} is not a valid document: ${JSON.stringify(loaded.violations)}`);
    }
    const result = await runAddEndpoint(loaded.document, { dir });
    if (!result.ok) {
      throw new Error(`add endpoint refused ${path}: ${result.refusal}: ${result.message}`);
    }
  }
}

type PluginManifest = { plugins?: { rules?: Record<string, string>[] } };

/**
 * The plugin ids a published package exposes. The package is the source of truth:
 * a release that adds or drops a rule changes this list without touching the test.
 * Each entry of `plugins.rules` names one rule and the GritQL file behind it.
 */
async function pluginIds(pkg: string, prefix: string): Promise<string[]> {
  const raw = await readFile(join(root, "node_modules", pkg, "biome-manifest.json"), "utf8");
  const manifest = JSON.parse(raw) as PluginManifest;
  return (manifest.plugins?.rules ?? []).flatMap((entry) =>
    Object.keys(entry).map((name) => `${prefix}/${name}`),
  );
}

/**
 * Biome resolves a plugin package from the `node_modules` next to the config, and
 * the generated project lives in a temporary directory with none of its own.
 */
async function linkPlugins(dir: string): Promise<void> {
  await mkdir(join(dir, "node_modules"), { recursive: true });
  for (const pkg of ["biome-quality", "biome-security"]) {
    await symlink(join(root, "node_modules", pkg), join(dir, "node_modules", pkg));
  }
}

async function config(dir: string, plugins: string[], parser: Record<string, unknown>): Promise<string> {
  const path = join(dir, "biome.json");
  const body = {
    plugins,
    linter: { enabled: true, rules: { preset: "none" } },
    formatter: { enabled: false },
    files: { includes: ["src/**", "test/**"] },
    javascript: { parser },
  };
  await writeFile(path, `${JSON.stringify(body, null, 2)}\n`, "utf8");
  return path;
}

type Reporter = {
  summary: { errors: number; warnings: number; skipped: number };
  diagnostics: { severity: string; category: string; message: string }[];
};

describe("the generated project under the published Biome plugin rule sets", () => {
  let generated: string;
  let plugins: string[];

  beforeAll(async () => {
    generated = await mkdtemp(join(tmpdir(), "dev-mcp-biome-"));
    const init = await runInit(answers, { dir: generated });
    if (!init.ok) {
      throw new Error(`init refused the run: ${init.refusal}: ${init.message}`);
    }
    await addCorpus(generated);
    await linkPlugins(generated);
    plugins = [
      ...(await pluginIds("biome-quality", "biome-quality")),
      ...(await pluginIds("biome-security", "biome-security")),
    ];
  }, 60_000);

  afterAll(async () => {
    if (generated !== undefined) {
      await rm(generated, { recursive: true, force: true });
    }
  });

  it("loads every plugin rule of both published packages", async () => {
    expect(plugins).toHaveLength(16);
    const path = await config(generated, plugins, {});
    const { stdout } = await run(biome, ["inspect", "plugins", "--config-path", path], { cwd: generated });

    // The report groups rules under their package and prints the bare rule name.
    expect(stdout).toContain(`enables ${plugins.length} plugin rules`);
    for (const plugin of plugins) {
      const [pkg, name] = plugin.split("/");
      expect(stdout).toContain(pkg);
      expect(stdout).toContain(name);
    }
  });

  it("lints the corpus with no diagnostic", async () => {
    const path = await config(generated, plugins, { unsafeParameterDecoratorsEnabled: true });
    const { stdout } = await run(biome, ["lint", "--config-path", path, "--reporter=json", generated], {
      cwd: generated,
    });
    const report = JSON.parse(stdout) as Reporter;

    expect(report.diagnostics).toEqual([]);
    expect(report.summary.errors).toBe(0);
    expect(report.summary.warnings).toBe(0);
  }, 60_000);

  it("reports the parameter decorators when the parser flag is dropped", async () => {
    const path = await config(generated, plugins, {});
    const failure = await run(biome, ["lint", "--config-path", path, "--reporter=json", generated], {
      cwd: generated,
    }).then(
      () => ({ code: 0, stdout: "" }),
      (error: { code?: number; stdout?: string }) => ({ code: error.code, stdout: error.stdout }),
    );
    const report = JSON.parse(failure.stdout ?? "{}") as Reporter;

    expect(failure.code).toBe(1);
    expect(report.summary.errors).toBe(10);
    expect(report.diagnostics.every((entry) => entry.category === "parse")).toBe(true);
  }, 60_000);
});
