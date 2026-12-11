import { run, type ReleaseTagIo } from "../../src/release/cli.js";
import { checkReleaseTag } from "../../src/release/tag.js";

describe("the tag that releases a version", () => {
  it("accepts a tag that is v followed by the version in the manifest", () => {
    expect(checkReleaseTag("v0.1.0", "0.1.0")).toEqual({ ok: true, version: "0.1.0" });
  });

  it("refuses a tag naming a version the manifest does not carry", () => {
    expect(checkReleaseTag("v0.2.0", "0.1.0")).toEqual({
      ok: false,
      reason: 'the tag "v0.2.0" does not match version 0.1.0 in package.json',
    });
  });

  it("refuses a tag without the v prefix, naming the missing prefix", () => {
    expect(checkReleaseTag("0.1.0", "0.1.0")).toEqual({
      ok: false,
      reason: 'the tag "0.1.0" must start with v, as in v0.1.0',
    });
  });

  it("refuses a prerelease suffix the manifest does not carry", () => {
    expect(checkReleaseTag("v0.1.0-rc.1", "0.1.0")).toEqual({
      ok: false,
      reason: 'the tag "v0.1.0-rc.1" does not match version 0.1.0 in package.json',
    });
  });

  it("accepts a prerelease only when the manifest carries the same one", () => {
    expect(checkReleaseTag("v1.2.3-rc.2", "1.2.3-rc.2")).toEqual({ ok: true, version: "1.2.3-rc.2" });
  });

  it("refuses an empty tag before comparing anything", () => {
    expect(checkReleaseTag("", "0.1.0")).toEqual({
      ok: false,
      reason: "no tag was given: a release runs from a tag such as v0.1.0",
    });
  });
});

/** Captures what the command wrote, so each case can assert both streams. */
function capture(argv: string[], version: string): { code: number; out: string; err: string } {
  const io: ReleaseTagIo = {
    out: (text) => {
      written.out += text;
    },
    err: (text) => {
      written.err += text;
    },
  };
  const written = { out: "", err: "" };
  const code = run(argv, version, io);
  return { code, out: written.out, err: written.err };
}

describe("the command the workflow calls", () => {
  it("exits 0 and names the version when the tag is the manifest version", () => {
    expect(capture(["v0.1.0"], "0.1.0")).toEqual({
      code: 0,
      out: "releasing 0.1.0 from tag v0.1.0\n",
      err: "",
    });
  });

  it("exits 1 on a mismatched tag, naming both values, so the step fails", () => {
    expect(capture(["v0.2.0"], "0.1.0")).toEqual({
      code: 1,
      out: "",
      err: 'the tag "v0.2.0" does not match version 0.1.0 in package.json\n',
    });
  });

  it("exits 2 with the usage line when it is given no tag or two", () => {
    const usage = { code: 2, out: "", err: "usage: node dist/release/cli.js <tag>\n" };
    expect(capture([], "0.1.0")).toEqual(usage);
    expect(capture(["v0.1.0", "v0.2.0"], "0.1.0")).toEqual(usage);
  });

  it("exits 2 rather than accepting a tag when the manifest carries no version", () => {
    expect(capture(["v0.1.0"], "")).toEqual({
      code: 2,
      out: "",
      err: "package.json carries no version string\n",
    });
  });

  it("exits 1 without printing anything to stdout", () => {
    expect(capture(["v9.9.9"], "0.1.0").out).toBe("");
  });
});
