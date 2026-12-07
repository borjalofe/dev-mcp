import { parseAddEndpointArgs } from "../../src/endpoint/args.js";

describe("add endpoint arguments", () => {
  it("takes a document path and defaults to the current directory", () => {
    expect(parseAddEndpointArgs(["product.endpoint.json"])).toEqual({
      ok: true,
      args: { documentPath: "product.endpoint.json", dir: ".", print: false },
    });
  });

  it("accepts --dir and --print in either order", () => {
    expect(parseAddEndpointArgs(["--print", "product.endpoint.json", "--dir", "shop"])).toEqual({
      ok: true,
      args: { documentPath: "product.endpoint.json", dir: "shop", print: true },
    });
    expect(parseAddEndpointArgs(["product.endpoint.json", "--dir", "shop", "--print"])).toMatchObject({
      ok: true,
      args: { dir: "shop", print: true },
    });
  });

  it("refuses a run with no document, because there is nothing to emit", () => {
    expect(parseAddEndpointArgs([])).toEqual({
      ok: false,
      message: "a document path is required: add endpoint <document.json>",
    });
    expect(parseAddEndpointArgs(["--print"])).toMatchObject({ ok: false });
  });

  it("refuses a second document instead of guessing which one wins", () => {
    expect(parseAddEndpointArgs(["one.json", "two.json"])).toEqual({
      ok: false,
      message: 'unexpected argument "two.json"',
    });
  });

  it("refuses an unknown option, which would otherwise be silently ignored", () => {
    expect(parseAddEndpointArgs(["one.json", "--force"])).toEqual({
      ok: false,
      message: "--force is not a supported option",
    });
  });

  it("refuses a --dir without a value", () => {
    expect(parseAddEndpointArgs(["one.json", "--dir"])).toEqual({
      ok: false,
      message: "--dir needs a value",
    });
  });
});
