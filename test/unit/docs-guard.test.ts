import { evaluate } from "../../src/docs-guard/rule.js";

const body = "Closes #6";

describe("docs-guard", () => {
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

  it("passes when the pull request body states that nothing user-visible changed", () => {
    const decision = evaluate({
      changedFiles: ["src/cli.ts"],
      pullRequestBody: "Refactor only: No User-Visible Behavior changes here.",
    });

    expect(decision.ok).toBe(true);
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
});
