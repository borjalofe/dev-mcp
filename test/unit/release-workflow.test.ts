import { readFileSync } from "node:fs";

/**
 * The release workflow is YAML, so nothing runs it here: these assertions pin the
 * properties a reader relies on, so that a later edit that removes one of them has
 * to remove a test as well. They are about the file's structure, not about GitHub
 * Actions semantics, which only a real run exercises.
 */
const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), "utf8");

const workflow = read("../../.github/workflows/release.yml");
const ci = read("../../.github/workflows/ci.yml");
const manifest = JSON.parse(read("../../package.json")) as {
  scripts: Record<string, string>;
  version: string;
};
const nvmrc = read("../../.nvmrc").trim();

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
    throw new Error(`release.yml has no ${name} job`);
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

/** Where each of these runs, in the given job, so order can be asserted. */
function positionIn(text: string, snippet: string): number {
  const at = text.indexOf(snippet);
  expect({ snippet, found: at >= 0 }).toEqual({ snippet, found: true });
  return at;
}

function versionParts(text: string): number[] {
  return text.split(".").map((part) => Number(part));
}

const verify = job("verify");
const publish = job("publish");

describe("the release workflow, on S1: the same gates as a pull request, on the pinned Node", () => {
  it("type checks with noEmit and reads the Node version from .nvmrc", () => {
    expect(manifest.scripts.typecheck).toBe("tsc --noEmit");
    expect(verify).toContain("node-version-file: .nvmrc");
  });

  it("pins a Node version the registry's trusted publishing accepts", () => {
    // npm requires Node 22.14.0 or later for trusted publishing.
    const [major = 0, minor = 0] = versionParts(nvmrc);
    expect(major > 22 || (major === 22 && minor >= 14)).toBe(true);
  });

  it("installs, type checks, builds and tests before it checks the tag", () => {
    const order = [
      "run: npm ci",
      "run: npm run typecheck",
      "run: npm run build",
      "run: npm test",
      'node dist/release/cli.js "$TAG"',
    ].map((snippet) => positionIn(verify, snippet));
    expect(order).toEqual([...order].sort((left, right) => left - right));
  });
});

describe("the release workflow, on S2: the tag is the version, or nothing runs", () => {
  it("triggers on a push of any v-prefixed tag, and on nothing else", () => {
    // The whole block, not a substring: adding branches, pull_request or
    // workflow_dispatch here would start a publish path nobody asked for.
    expect(stripped).toMatch(/^on:\n {2}push:\n {4}tags: \["v\*"\]\npermissions:/mu);
  });

  it("passes the tag from the ref, and checks it in both jobs", () => {
    for (const text of [verify, publish]) {
      expect(text).toContain("TAG: ${{ github.ref_name }}");
      expect(text).toContain('node dist/release/cli.js "$TAG"');
    }
  });

  it("checks the tag after the build and before the publish", () => {
    const built = positionIn(publish, "run: npm run build");
    const checked = positionIn(publish, 'node dist/release/cli.js "$TAG"');
    const published = positionIn(publish, "run: npm publish");
    expect(built < checked && checked < published).toBe(true);
  });
});

describe("the release workflow, on S3: the workflow's identity, never a secret", () => {
  it("keeps the default permissions read-only and grants the token to the publishing job alone", () => {
    expect(stripped).toMatch(/^on:\n {2}push:\n {4}tags: \["v\*"\]\npermissions:\n {2}contents: read\nconcurrency:/mu);
    expect(publish).toContain("id-token: write");
    expect(publish).toContain("contents: read");
    expect(verify).not.toContain("id-token");
    expect(publish).toContain("needs: verify");
  });

  it("carries no token material and asks for no provenance flag", () => {
    expect(stripped).not.toMatch(/NODE_AUTH_TOKEN|NPM_TOKEN|secrets\.|_authToken/u);
    // A comment may name the flag; no step may pass it.
    expect(stripped).not.toMatch(/^\s*run:.*--provenance/mu);
    expect(publish).toContain("registry-url: \"https://registry.npmjs.org\"");
  });

  it("installs an npm CLI the registry's trusted publishing accepts", () => {
    const floor = /npm@\^(\d+\.\d+\.\d+)/u.exec(publish);
    expect(floor).not.toBeNull();
    const [major = 0, minor = 0, patch = 0] = versionParts(floor?.[1] ?? "0.0.0");
    // npm requires 11.5.1 or later for trusted publishing.
    const atLeastFloor = major > 11 || (major === 11 && (minor > 5 || (minor === 5 && patch >= 1)));
    expect(atLeastFloor).toBe(true);
  });

  it("publishes with the plain command, from an action pinned like the CI ones", () => {
    // The plain command and nothing assembled from a variable: `npm publish
    // ${{ env.FLAGS }}` would put the flag one indirection away from a grep.
    expect(publish).toMatch(/^\s*run: npm publish$/mu);
    const uses = (text: string): string[] =>
      [...new Set([...text.matchAll(/uses: (\S+)/gu)].map((match) => match[1] ?? ""))].sort();
    // The same actions at the same commits as the pull request workflow, so a release
    // cannot run code a review of ci.yml never saw.
    expect(uses(workflow)).toEqual(uses(ci));
    for (const reference of uses(workflow)) {
      expect(reference).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/u);
    }
  });

  it("publishes only after the gate the package declares, which runs it again", () => {
    expect(manifest.scripts.prepublishOnly).toBe("npm run typecheck && npm run build && npm test");
  });
});
