import { formatViolation } from "../../src/contract/violation.js";
import { loadEndpointDocument } from "../../src/contract/load.js";

const violationsOf = (text: string) => {
  const result = loadEndpointDocument(text);
  if (result.ok) {
    throw new Error("expected the loader to reject the document");
  }
  return result.violations;
};

describe("loading a document", () => {
  it("reports malformed JSON once, at the document root", () => {
    const violations = violationsOf('{"schemaVersion": ');
    expect(violations).toHaveLength(1);
    expect(violations[0]?.pointer).toBe("");
    expect(violations[0]?.message).toMatch(/not valid JSON/);
  });

  it("reports a root that is not an object", () => {
    const violations = violationsOf("[]");
    expect(violations).toHaveLength(1);
    expect(violations[0]?.pointer).toBe("");
    expect(violations[0]?.message).toMatch(/must be object/);
  });

  it("returns violations, never throws, on values no JSON document can hold", () => {
    for (const garbage of [undefined, null, 42, "", "[]", "{}", Symbol("s"), 1n, () => {}]) {
      expect(() => loadEndpointDocument(garbage as unknown as string)).not.toThrow();
    }
  });

  it("stops at the structural gate instead of piling semantic noise on top", () => {
    const violations = violationsOf(
      JSON.stringify({
        schemaVersion: "0.1.0",
        kind: "endpoint",
        project: { name: "p" },
        endpoint: { method: "DELETE" },
        stories: [],
      }),
    );
    expect(violations.length).toBeGreaterThan(0);
    expect(violations.every((violation) => /required property|allowed values|fewer than/.test(violation.message))).toBe(true);
    expect(violations.some((violation) => violation.message.includes("pattern"))).toBe(false);
  });
});

describe("formatting a violation", () => {
  it("keeps the pointer and the message together", () => {
    expect(formatViolation({ pointer: "/endpoint/path", message: "must match pattern" })).toBe(
      "/endpoint/path: must match pattern",
    );
  });

  it("marks the document root as $", () => {
    expect(formatViolation({ pointer: "", message: "must be object" })).toBe("$: must be object");
  });
});
