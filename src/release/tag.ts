/**
 * A release runs from a tag, and the tag is the only thing that authorizes it.
 * The tag and the manifest therefore have to name the same version: publishing
 * `v0.2.0` while `package.json` still says `0.1.0` would put a version on the
 * registry that no commit declares, and npm would accept it.
 *
 * The rule is a function so it can be tested without a runner, a tag or a
 * registry, and so the workflow only has to print what it answers.
 */
export type TagVerdict =
  | { ok: true; version: string }
  | { ok: false; reason: string };

/** The verdict for one tag against the version the manifest declares. */
export function checkReleaseTag(tag: string, version: string): TagVerdict {
  if (tag === "") {
    return {
      ok: false,
      reason: "no tag was given: a release runs from a tag such as v0.1.0",
    };
  }
  if (!tag.startsWith("v")) {
    return {
      ok: false,
      reason: `the tag "${tag}" must start with v, as in v${version}`,
    };
  }
  if (tag.slice(1) !== version) {
    return {
      ok: false,
      reason: `the tag "${tag}" does not match version ${version} in package.json`,
    };
  }
  return { ok: true, version };
}
