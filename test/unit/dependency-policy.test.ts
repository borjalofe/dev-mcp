import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";

/**
 * Two advisory families reach this project only through development dependencies and
 * no upstream release fixes them for the pins it uses: glob up to 14.0.5 carries an
 * AbortSignal cancellation bypass and an absolute-ignore bypass, and minimatch
 * 7.0.0 - 11.0.7 carries a globparts denial of service and an escape() that matches
 * more or less than its input. package.json pins the patched lines with `overrides`
 * and the lockfile is regenerated from them; the audit job gates at the moderate
 * severity those advisories were published under. These assertions pin that decision:
 * dropping an override, or landing a lockfile that still resolves the vulnerable
 * lines, turns one of them red. The reasoning, and the measured alternatives that did
 * not work, are in docs/adr/0009-the-audit-gate-and-pinned-dependency-overrides.md.
 */
const read = (relative: string): string => readFileSync(new URL(relative, import.meta.url), "utf8");

const requireFromHere = createRequire(import.meta.url);

type Manifest = {
  dependencies?: Record<string, string>;
  overrides?: Record<string, string>;
};

type LockEntry = { version?: string; dev?: boolean };
type Lockfile = { packages?: Record<string, LockEntry> };

const manifest: Manifest = JSON.parse(read("../../package.json"));
const lockfile: Lockfile = JSON.parse(read("../../package-lock.json"));
const overrides = manifest.overrides ?? {};

/** Every installed instance of one package, at any nesting depth, with its entry. */
function installed(name: string): LockEntry[] {
  const suffix = `node_modules/${name}`;
  return Object.entries(lockfile.packages ?? {})
    .filter(([path]) => path === suffix || path.endsWith(`/${suffix}`))
    .map(([, entry]) => entry);
}

/** The lowest version a range accepts, which is what the override exists to enforce. */
function floor(range: string): number[] {
  const found = /\d+(?:\.\d+)*/u.exec(range);
  if (found === null) {
    throw new Error(`override range ${range} has no version`);
  }
  return found[0].split(".").map(Number);
}

function atLeast(version: string, minimum: number[]): boolean {
  const parts = version.split(".").map(Number);
  for (let index = 0; index < Math.max(parts.length, minimum.length); index += 1) {
    const got = parts[index] ?? 0;
    const want = minimum[index] ?? 0;
    if (got !== want) {
      return got > want;
    }
  }
  return true;
}

describe("the dependency policy, on issue 41: the advisories are cleared by pins", () => {
  it("pins glob and minimatch to the lines the advisories were patched in", () => {
    expect(overrides.glob).toBe("^15.0.3");
    expect(overrides.minimatch).toBe("^11.0.12");
  });

  it("resolves every instance of both packages at or above the pinned floor", () => {
    for (const [name, range] of Object.entries({ glob: overrides.glob, minimatch: overrides.minimatch })) {
      expect(typeof range).toBe("string");
      const entries = installed(name);
      expect(entries.length).toBeGreaterThan(0);
      for (const entry of entries) {
        expect(atLeast(entry.version ?? "0.0.0", floor(range as string))).toBe(true);
      }
    }
  });

  it("adds no runtime dependency, because both packages arrive through development tooling", () => {
    expect(manifest.dependencies ?? {}).not.toHaveProperty("glob");
    expect(manifest.dependencies ?? {}).not.toHaveProperty("minimatch");
    for (const name of ["glob", "minimatch"]) {
      for (const entry of installed(name)) {
        expect(entry.dev).toBe(true);
      }
    }
  });
});

/** The slice of the test-exclude constructor this file drives. */
type TestExcludeConstructor = new (options: {
  cwd: string;
  include?: string[];
  exclude?: string[];
}) => { shouldInstrument(filePath: string): boolean };

describe("the coverage path, on issue 43: the pinned lines are the ones tooling loads", () => {
  /** A throwaway tree with one source file and one test file, removed after use. */
  function withTree<T>(use: (cwd: string) => T): T {
    const cwd = mkdtempSync(join(tmpdir(), "dev-mcp-coverage-"));
    try {
      mkdirSync(join(cwd, "src"), { recursive: true });
      writeFileSync(join(cwd, "src", "service.ts"), "export const service = 1;\n");
      writeFileSync(join(cwd, "src", "service.test.ts"), "export const test = 1;\n");
      return use(cwd);
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }

  it("classifies sources the way coverage collection asks it to", () => {
    const TestExclude = requireFromHere("test-exclude") as TestExcludeConstructor;
    withTree((cwd) => {
      const excluder = new TestExclude({ cwd, include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] });
      expect(excluder.shouldInstrument(join(cwd, "src", "service.ts"))).toBe(true);
      expect(excluder.shouldInstrument(join(cwd, "src", "service.test.ts"))).toBe(false);
    });
  });

  it("resolves the packages coverage loads at or above the pinned floors", () => {
    // Resolving from test-exclude's own directory is the point: it reads whatever it
    // would load at run time, not what this file happens to find first.
    const fromTestExclude = createRequire(requireFromHere.resolve("test-exclude"));
    for (const name of ["glob", "minimatch"]) {
      const range = overrides[name];
      expect(typeof range).toBe("string");
      const version = (fromTestExclude(`${name}/package.json`) as { version: string }).version;
      expect(atLeast(version, floor(range as string))).toBe(true);
    }
  });
});
