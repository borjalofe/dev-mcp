import { readFileSync } from "node:fs";

/**
 * The security review workflow is YAML, so nothing runs it here: these assertions
 * pin the properties that keep it a review path rather than a second way into the
 * registry. A later edit that removes one of them has to remove a test as well. They
 * are about the file's structure, not about GitHub Actions semantics, which only a
 * real run exercises.
 */
const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), "utf8");

const workflow = read("../../.github/workflows/security-review.yml");
const ci = read("../../.github/workflows/ci.yml");

/** The workflow without comments and blank lines, so structure can be matched. */
const stripped = workflow
  .split("\n")
  .filter((line) => !/^\s*#/u.test(line) && line.trim() !== "")
  .join("\n");

/** One job's text: its key to the next job key, which is two spaces indented. */
function job(name: string): string {
  const lines = workflow.split("\n");
  const start = lines.indexOf(`  ${name}:`);
  if (start === -1) {
    throw new Error(`security-review.yml has no ${name} job`);
  }
  const body: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (/^ {2}\S/u.test(line)) {
      break;
    }
    body.push(line);
  }
  return body.join("\n");
}

/** Every action reference in the text, deduplicated and sorted. */
function uses(text: string): string[] {
  return [...new Set([...text.matchAll(/uses: (\S+)/gu)].map((match) => match[1] ?? ""))].sort();
}

/** The pinned reference for one action, or an empty string when it is absent. */
function pinOf(text: string, action: string): string {
  return uses(text).find((reference) => reference.startsWith(`actions/${action}@`)) ?? "";
}

const audit = job("audit");
const review = job("dependency-review");

describe("the security review workflow, on S1: what it runs on, and what it reaches", () => {
  it("triggers on a pull request, a push to main and a daily schedule, and on nothing else", () => {
    // The whole block, not a substring: adding a branch filter, a tag filter or a
    // workflow_dispatch here would start a review path nobody asked for.
    expect(stripped).toMatch(
      /^on:\n {2}pull_request:\n {2}push:\n {4}branches: \[main\]\n {2}schedule:\n {4}- cron: "[^"]+"\npermissions:\n {2}contents: read\nconcurrency:/mu,
    );
  });

  it("audits the lockfile and reviews the dependency diff of a pull request", () => {
    expect(audit).toContain("run: npm audit --audit-level=moderate");
    expect(review).toContain("fail-on-severity: high");
    expect(pinOf(workflow, "dependency-review-action")).not.toBe("");
  });

  it("schedules the audit once a day, on a five-field cron", () => {
    const cron = /- cron: "([^"]+)"/u.exec(stripped)?.[1] ?? "";
    expect(cron.split(/\s+/u)).toHaveLength(5);
  });

  it("confines the dependency review to pull requests and runs the audit everywhere", () => {
    expect(review).toContain("if: github.event_name == 'pull_request'");
    expect(audit).not.toContain("if:");
  });
});

describe("the security review workflow, on S6: it holds no publish authority", () => {
  it("would fail if the workflow asked for an OIDC identity", () => {
    expect(stripped).not.toMatch(/id-token/u);
  });

  it("would fail if any job asked for a permission that writes", () => {
    expect(stripped).not.toMatch(/: write\b/u);
  });

  it("would fail if the workflow ran on pull_request_target", () => {
    expect(stripped).not.toMatch(/pull_request_target/u);
  });

  it("would fail if a step read a token secret", () => {
    expect(stripped).not.toMatch(/secrets\.|NPM_TOKEN|NODE_AUTH_TOKEN|_authToken|registry-url/u);
  });

  it("would fail if it reached the registry at all", () => {
    expect(stripped).not.toMatch(/^\s*run:.*npm (publish|stage|deprecate|owner|token)/mu);
    expect(stripped).not.toMatch(/registry\.npmjs\.org/u);
  });

  it("would fail on an action that is not pinned to a commit", () => {
    expect(uses(workflow).length).toBeGreaterThan(0);
    for (const reference of uses(workflow)) {
      expect(reference).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/u);
    }
  });

  it("would fail if the shared actions drifted from the commits ci.yml pins", () => {
    for (const action of ["checkout", "setup-node"]) {
      expect(pinOf(workflow, action)).toBe(pinOf(ci, action));
      expect(pinOf(workflow, action)).not.toBe("");
    }
  });
});

describe("the security review workflow, on S7: one run per ref, and the Node the rest uses", () => {
  it("cancels a superseded pull request run and never a scheduled or push run", () => {
    expect(stripped).toContain("cancel-in-progress: ${{ github.event_name == 'pull_request' }}");
  });

  it("reads the Node version from .nvmrc", () => {
    for (const text of [audit]) {
      expect(text).toContain("node-version-file: .nvmrc");
    }
  });

  it("installs from the committed lockfile before it audits", () => {
    const install = audit.indexOf("run: npm ci");
    const scanned = audit.indexOf("run: npm audit --audit-level=moderate");
    expect(install >= 0 && install < scanned).toBe(true);
  });
});
