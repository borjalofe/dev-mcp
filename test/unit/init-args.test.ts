import { parseInitArgs } from "../../src/init/args.js";

describe("parseInitArgs", () => {
  it("defaults the directory to the working directory and the version header to X-API-Version", () => {
    const result = parseInitArgs(["--name", "product-api"]);

    expect(result).toEqual({
      ok: true,
      args: { name: "product-api", dir: ".", versionHeader: "X-API-Version" },
    });
  });

  it("takes the directory and the version header from the command line", () => {
    const result = parseInitArgs([
      "--name",
      "product-api",
      "--dir",
      "/tmp/product-api",
      "--version-header",
      "X-My-Version",
    ]);

    expect(result).toEqual({
      ok: true,
      args: { name: "product-api", dir: "/tmp/product-api", versionHeader: "X-My-Version" },
    });
  });

  it("rejects a command line without a name", () => {
    const result = parseInitArgs(["--dir", "/tmp/product-api"]);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("--name");
  });

  it("rejects a flag value that is missing", () => {
    const result = parseInitArgs(["--name"]);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("--name");
  });

  it("rejects an unknown flag instead of ignoring it", () => {
    const result = parseInitArgs(["--name", "product-api", "--bogus"]);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("--bogus");
  });

  it("rejects a name that cannot be a package name", () => {
    const result = parseInitArgs(["--name", "Product API"]);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("Product API");
  });

  it("rejects a header that is not an HTTP header name", () => {
    const result = parseInitArgs(["--name", "product-api", "--version-header", "not a header"]);

    expect(result.ok).toBe(false);
    expect(result.ok ? "" : result.message).toContain("not a header");
  });
});
