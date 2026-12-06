/**
 * The documentation rule of this repository, as a pure function.
 *
 * A pull request that changes what the package does must change what describes
 * it. When the change is genuinely invisible to a user, the pull request body
 * starts a line with the exact phrase below, which is the one escape hatch this
 * rule accepts. The declaration counts only at the start of a line: a body that
 * quotes or discusses the phrase is not claiming the exemption. The alternative
 * - a blocked pull request with no explanation - is how a guard becomes
 * something people work around.
 */

export type GuardInput = {
  readonly changedFiles: readonly string[];
  readonly pullRequestBody: string;
};

export type GuardDecision = {
  readonly ok: boolean;
  readonly reason: string;
};

const SOURCE_PREFIX = "src/";
const DOCUMENTATION_PREFIXES = ["docs/"] as const;
const DOCUMENTATION_FILES = ["README.md"] as const;

export const EXEMPTION_PHRASE = "no user-visible behavior";

/**
 * A changed path arrives from `git diff --name-only`, which never prints `./`,
 * but a hand written file list may, and `./src/cli.ts` must not pass as a path
 * outside `src/`. Leading `./` and `/` are not part of the identity of a path.
 */
function normalizePath(path: string): string {
  let normalized = path.trim();

  while (normalized.startsWith("./") || normalized.startsWith("/")) {
    normalized = normalized.startsWith("./") ? normalized.slice(2) : normalized.slice(1);
  }

  return normalized;
}

function declaresExemption(pullRequestBody: string): boolean {
  return pullRequestBody
    .split(/\r?\n/)
    .some((line) => line.trim().toLowerCase().startsWith(EXEMPTION_PHRASE));
}

function isDocumentation(path: string): boolean {
  return (
    DOCUMENTATION_PREFIXES.some((prefix) => path.startsWith(prefix)) ||
    DOCUMENTATION_FILES.some((file) => path === file)
  );
}

export function evaluate(input: GuardInput): GuardDecision {
  const changed = input.changedFiles.map(normalizePath).filter((path) => path !== "");

  if (changed.length === 0) {
    return { ok: true, reason: "no changed files to check" };
  }

  const sources = changed.filter((path) => path.startsWith(SOURCE_PREFIX));
  if (sources.length === 0) {
    return { ok: true, reason: "no file under src/ changed" };
  }

  const documentation = changed.filter(isDocumentation);
  if (documentation.length > 0) {
    return {
      ok: true,
      reason: `source and documentation changed together: ${documentation.join(", ")}`,
    };
  }

  if (declaresExemption(input.pullRequestBody)) {
    return {
      ok: true,
      reason: `the pull request body declares "${EXEMPTION_PHRASE}" at the start of a line`,
    };
  }

  return {
    ok: false,
    reason: `${sources.join(", ")} changed with no path under docs/ and no README.md change. Update the documentation that describes this behavior, or start a line of the pull request body with "${EXEMPTION_PHRASE}".`,
  };
}
