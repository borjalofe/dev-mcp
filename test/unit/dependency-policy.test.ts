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

type DependencyMap = Record<string, string>;

type Manifest = {
  dependencies?: DependencyMap;
  optionalDependencies?: DependencyMap;
  peerDependencies?: DependencyMap;
  devDependencies?: DependencyMap;
  overrides?: DependencyMap;
};

type LockEntry = { version?: string; dev?: boolean };
type Lockfile = { packages?: Record<string, LockEntry> };

const manifest: Manifest = JSON.parse(read("../../package.json"));
const lockfile: Lockfile = JSON.parse(read("../../package-lock.json"));
const overrides = manifest.overrides ?? {};

/** The two packages the overrides pin, and the fields that decide who receives them. */
const PACKAGES = ["glob", "minimatch"] as const;
const RUNTIME_FIELDS = ["dependencies", "optionalDependencies", "peerDependencies"] as const;
const DEVELOPMENT_FIELDS = ["devDependencies"] as const;

/** Every installed instance of one package, at any nesting depth, with its entry. */
function installed(name: string): LockEntry[] {
  const suffix = `node_modules/${name}`;
  return Object.entries(lockfile.packages ?? {})
    .filter(([path]) => path === suffix || path.endsWith(`/${suffix}`))
    .map(([, entry]) => entry);
}

/** The lowest version a range accepts, which is what the override exists to enforce. */
function floor(range: string): string {
  const found = /\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?/u.exec(range);
  if (found === null) {
    throw new Error(`override range ${JSON.stringify(range)} has no version`);
  }
  return found[0];
}

type Version = Readonly<{
  release: readonly [number, number, number];
  prerelease: readonly (string | number)[];
}>;

const SEMANTIC_VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/u;

/** Split a version into the parts precedence cares about, dropping build metadata. */
function parseVersion(version: string): Version {
  const found = SEMANTIC_VERSION.exec(version);
  const [, major, minor, patch, prerelease] = found ?? [];
  if (found === null || major === undefined || minor === undefined || patch === undefined) {
    throw new Error(`${JSON.stringify(version)} is not a semantic version`);
  }
  return {
    release: [Number(major), Number(minor), Number(patch)],
    prerelease:
      prerelease === undefined
        ? []
        : prerelease.split(".").map((part) => (/^\d+$/u.test(part) ? Number(part) : part)),
  };
}

/**
 * Semver precedence: release segments first, then the prerelease, which ranks below its own
 * release and compares identifier by identifier, numeric before alphanumeric.
 */
function compare(left: Version, right: Version): number {
  const [leftMajor, leftMinor, leftPatch] = left.release;
  const [rightMajor, rightMinor, rightPatch] = right.release;
  const core: [number, number][] = [
    [leftMajor, rightMajor],
    [leftMinor, rightMinor],
    [leftPatch, rightPatch],
  ];
  for (const [got, want] of core) {
    if (got !== want) {
      return got > want ? 1 : -1;
    }
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    return Math.sign(right.prerelease.length - left.prerelease.length);
  }
  const length = Math.max(left.prerelease.length, right.prerelease.length);
  for (let index = 0; index < length; index += 1) {
    const got = left.prerelease[index];
    const want = right.prerelease[index];
    if (got === undefined) {
      return -1;
    }
    if (want === undefined) {
      return 1;
    }
    if (got === want) {
      continue;
    }
    if (typeof got === "number" && typeof want === "number") {
      return got > want ? 1 : -1;
    }
    if (typeof got === "number") {
      return -1;
    }
    if (typeof want === "number") {
      return 1;
    }
    return got > want ? 1 : -1;
  }
  return 0;
}

function atLeast(version: string, minimum: string): boolean {
  return compare(parseVersion(version), parseVersion(minimum)) >= 0;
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

});

describe("the runtime fields, on issue 45: nothing shipping to consumers names a pinned package", () => {
  it("names neither package in a field that reaches a consumer", () => {
    for (const field of RUNTIME_FIELDS) {
      for (const name of PACKAGES) {
        expect(manifest[field] ?? {}).not.toHaveProperty(name);
      }
    }
    // The lockfile agrees: every resolved instance is a development dependency.
    for (const name of PACKAGES) {
      for (const entry of installed(name)) {
        expect(entry.dev).toBe(true);
      }
    }
  });

  it("accounts for every dependency field the package carries, so a new one cannot slip past", () => {
    const accounted = [...RUNTIME_FIELDS, ...DEVELOPMENT_FIELDS] as string[];
    const carried = Object.keys(manifest).filter((key) => /ependencies$/u.test(key));
    expect(carried.filter((key) => !accounted.includes(key))).toEqual([]);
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
    for (const name of PACKAGES) {
      const range = overrides[name];
      expect(typeof range).toBe("string");
      const version = (fromTestExclude(`${name}/package.json`) as { version: string }).version;
      expect(atLeast(version, floor(range as string))).toBe(true);
    }
  });
});

describe("the floor comparison, on issue 44: semver precedence decides it", () => {
  it("accepts a higher release, and ignores build metadata the way the spec does", () => {
    expect(atLeast("15.0.4", floor("^15.0.3"))).toBe(true);
    expect(atLeast("15.0.3+build.5", floor("^15.0.3"))).toBe(true);
    expect(atLeast("15.0.4+build.5", floor("^15.0.3"))).toBe(true);
    expect(atLeast("14.9.9+build.5", floor("^15.0.3"))).toBe(false);
  });

  it("rejects a prerelease of the floor and accepts one of a later patch", () => {
    expect(atLeast("15.0.4-next", floor("^15.0.3"))).toBe(true);
    expect(atLeast("15.0.3-rc.1", floor("^15.0.3"))).toBe(false);
    expect(atLeast("15.0.0-beta", floor("^15.0.3"))).toBe(false);
    expect(atLeast("11.0.12-rc.1", floor("^11.0.12"))).toBe(false);
    expect(atLeast("11.0.13-rc.1", floor("^11.0.12"))).toBe(true);
  });

  it("orders prerelease identifiers by number, then by text, then by length", () => {
    expect(atLeast("15.0.3-alpha.1", "15.0.3-alpha")).toBe(true);
    expect(atLeast("15.0.3-alpha", "15.0.3-alpha.1")).toBe(false);
    expect(atLeast("15.0.3-alpha.2", "15.0.3-alpha.10")).toBe(false);
    expect(atLeast("15.0.3-beta", "15.0.3-alpha.99")).toBe(true);
    expect(atLeast("15.0.3-1", "15.0.3-alpha")).toBe(false);
  });

  it("refuses a string it cannot parse instead of comparing NaN", () => {
    expect(() => atLeast("15.0", floor("^15.0.3"))).toThrow(/15\.0/u);
    expect(() => atLeast("15.0.4", "15.x")).toThrow(/15\.x/u);
  });
});
