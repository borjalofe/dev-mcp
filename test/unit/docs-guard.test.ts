import { join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import { evaluate } from "../../src/docs-guard/rule.js";
import { run } from "../../src/docs-guard/cli.js";

const body = "Closes #6";
const FILES_PATH = "changed-files.txt";
const BODY_PATH = "pr-body.md";

type Captured = { readonly code: number; readonly out: string; readonly err: string };

/**
 * Runs the real entry point in process. The readers answer for the two paths the
 * invocation names and refuse every other one, the way the filesystem would.
 */
function invoke(
  argv: readonly string[],
  contents: { readonly files?: string; readonly body?: string } = {},
): Captured {
  let out = "";
  let err = "";

  const code = run(argv, {
    readFile: (path) => {
      if (path === FILES_PATH && contents.files !== undefined) return contents.files;
      if (path === BODY_PATH && contents.body !== undefined) return contents.body;
      throw Object.assign(new Error(`ENOENT: no such file or directory, open '${path}'`), {
        code: "ENOENT",
      });
    },
    writeOut: (text) => {
      out += text;
    },
    writeErr: (text) => {
      err += text;
    },
  });

  return { code, out, err };
}

function guard(files: string, pullRequestBody = body): Captured {
  return invoke(["--files", FILES_PATH, "--body", BODY_PATH], {
    files,
    body: pullRequestBody,
  });
}

describe("docs-guard rule", () => {
  it("passes when nothing changed", () => {
    expect(evaluate({ changedFiles: [], pullRequestBody: body })).toEqual({
      ok: true,
      reason: "no changed files to check",
    });
  });

  it("passes when only documentation changed", () => {
    const decision = evaluate({
      changedFiles: ["docs/proposals/v1-endpoint-pack.md"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(true);
  });

  it("passes when a source change also touches the docs", () => {
    const decision = evaluate({
      changedFiles: ["src/cli.ts", "docs/proposals/v1-endpoint-pack.md"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(true);
  });

  it("passes when a source change also touches the README", () => {
    const decision = evaluate({
      changedFiles: ["src/cli.ts", "README.md"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(true);
  });

  it("fails when a source change carries no documentation change", () => {
    const decision = evaluate({
      changedFiles: ["src/cli.ts", "test/unit/docs-guard.test.ts"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(false);
    expect(decision.reason).toContain("src/cli.ts");
    expect(decision.reason).toContain("no user-visible behavior");
  });

  it("passes when a line of the pull request body starts with the exemption", () => {
    const decision = evaluate({
      changedFiles: ["src/cli.ts"],
      pullRequestBody: "Refactor only.\n\nNo user-visible behavior: the output is unchanged.\n",
    });

    expect(decision.ok).toBe(true);
    expect(decision.reason).toContain("at the start of a line");
  });

  it("passes on a differently cased declaration with a justification on that line", () => {
    const decision = evaluate({
      changedFiles: ["src/cli.ts"],
      pullRequestBody: "  NO User-Visible BEHAVIOR - only the internal helper moved.  \n",
    });

    expect(decision.ok).toBe(true);
  });

  it("fails when the exemption is only mentioned in the middle of a sentence", () => {
    const decision = evaluate({
      changedFiles: ["src/cli.ts"],
      pullRequestBody:
        'This pull request does not merely assert "no user-visible behavior" without checking.\n',
    });

    expect(decision.ok).toBe(false);
    expect(decision.reason).toContain("src/cli.ts");
  });

  it("does not mistake a documentation path for a source change", () => {
    const decision = evaluate({
      changedFiles: ["docs/src/notes.md"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(true);
  });

  it("does not mistake a nested source path for a documentation change", () => {
    const decision = evaluate({
      changedFiles: ["src/docs-guard/rule.ts"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(false);
  });

  it("treats a leading ./ as part of the source path", () => {
    const decision = evaluate({
      changedFiles: ["./src/cli.ts"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(false);
    expect(decision.reason).toContain("src/cli.ts");
  });

  it("treats repeated leading ./ and a leading / as the same source path", () => {
    const decision = evaluate({
      changedFiles: ["././src/cli.ts", "/src/index.ts"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(false);
    expect(decision.reason).toContain("src/cli.ts");
    expect(decision.reason).toContain("src/index.ts");
  });

  it("treats a leading ./ documentation path as documentation", () => {
    const decision = evaluate({
      changedFiles: ["./src/cli.ts", "./docs/src/notes.md"],
      pullRequestBody: body,
    });

    expect(decision.ok).toBe(true);
  });
});

describe("docs-guard entry point", () => {
  it("exits 1 and names the source path when a source change carries no documentation", () => {
    const result = guard("src/cli.ts\ntest/unit/docs-guard.test.ts\n");

    expect(result.code).toBe(1);
    expect(result.err).toContain("docs-guard:");
    expect(result.err).toContain("src/cli.ts");
    expect(result.out).toBe("");
  });

  it("exits 0 when the same change also touches a path under docs/", () => {
    const result = guard("src/cli.ts\ndocs/proposals/v1-endpoint-pack.md\n");

    expect(result.code).toBe(0);
    expect(result.err).toBe("");
  });

  it("exits 0 when the same change also touches README.md", () => {
    const result = guard("src/cli.ts\nREADME.md\n");

    expect(result.code).toBe(0);
  });

  it("exits 1 when the body only mentions the exemption inline", () => {
    const result = guard(
      "src/cli.ts\n",
      'This pull request does not merely assert "no user-visible behavior" without checking.\n',
    );

    expect(result.code).toBe(1);
    expect(result.out).toBe("");
  });

  it("exits 0 when a line of the body starts with the exemption", () => {
    const result = guard("src/cli.ts\n", "Refactor only.\n\nno user-visible behavior\n");

    expect(result.code).toBe(0);
    expect(result.out).toContain("at the start of a line");
  });

  it("exits 1 when the only change is a ./ source path", () => {
    const result = guard("./src/cli.ts\n");

    expect(result.code).toBe(1);
    expect(result.err).toContain("src/cli.ts");
  });

  it("exits 2 with one line and no stack trace when --files names a missing path", () => {
    const missing = join(tmpdir(), `docs-guard-missing-${process.pid}-${Date.now()}.txt`);
    let out = "";
    let err = "";

    const code = run(["--files", missing], {
      writeOut: (text) => {
        out += text;
      },
      writeErr: (text) => {
        err += text;
      },
    });

    expect(code).toBe(2);
    expect(out).toBe("");
    expect(err).toContain("--files");
    expect(err).toContain(missing);
    expect(err).toContain("ENOENT");
    expect(err.split("\n").filter((line) => line !== "")).toHaveLength(1);
    expect(err).not.toContain("    at ");
    expect(err).not.toContain(".ts:");
  });

  it("exits 2 with one line and no stack trace when --body names a missing path", () => {
    const readable = fileURLToPath(new URL("../../package.json", import.meta.url));
    const missing = join(tmpdir(), `docs-guard-missing-body-${process.pid}-${Date.now()}.md`);
    let out = "";
    let err = "";

    const code = run(["--files", readable, "--body", missing], {
      writeOut: (text) => {
        out += text;
      },
      writeErr: (text) => {
        err += text;
      },
    });

    expect(code).toBe(2);
    expect(out).toBe("");
    expect(err).toContain("--body");
    expect(err).toContain(missing);
    expect(err).toContain("ENOENT");
    expect(err.split("\n").filter((line) => line !== "")).toHaveLength(1);
    expect(err).not.toContain("    at ");
  });

  it("exits 2 when --body names a path the reader cannot open", () => {
    let err = "";

    const code = run(["--files", FILES_PATH, "--body", BODY_PATH], {
      readFile: (path) => {
        if (path === FILES_PATH) return "src/cli.ts\ndocs/src/notes.md\n";
        throw new Error(`EACCES: permission denied, open '${path}'`);
      },
      writeOut: () => undefined,
      writeErr: (text) => {
        err += text;
      },
    });

    expect(code).toBe(2);
    expect(err).toContain("--body");
    expect(err).toContain(BODY_PATH);
    expect(err).toContain("EACCES");
  });

  it("exits 2 for an unknown flag", () => {
    const result = invoke(["--files", FILES_PATH, "--wat", "x"], { files: "src/cli.ts\n" });

    expect(result.code).toBe(2);
    expect(result.err).toContain("usage:");
    expect(result.out).toBe("");
  });

  it("exits 2 when --files is missing from the invocation", () => {
    const result = invoke(["--body", BODY_PATH], { body: "" });

    expect(result.code).toBe(2);
    expect(result.err).toContain("usage:");
  });

  it("exits 0 when --files names an empty file", () => {
    const result = guard("");

    expect(result.code).toBe(0);
    expect(result.out).toContain("no changed files to check");
    expect(result.err).toBe("");
  });
});
