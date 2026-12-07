import { readFile, rename, rm, writeFile } from "node:fs/promises";

import {
  insertBetweenAllMarkers,
  isGenerated,
  markerEnd,
  markerStart,
  type MarkerRegion,
  type RegionEdit,
} from "./markers.js";

export type { RegionEdit };

export type PatchRefusal = "module-not-found" | "not-generated" | "markers-missing";

export type PatchResult =
  | { ok: true; path: string; changed: boolean }
  | { ok: false; refusal: PatchRefusal; message: string };

/**
 * Adds entries to one list of a generated module, between that list's markers.
 *
 * Every refusal happens before a byte is written, and the write itself goes
 * through a temporary file in the same directory, so a failure never leaves a
 * module half-patched. A patch that would not change the file is not written at
 * all, which is what makes a second run of the same endpoint a no-op.
 */
export async function patchModule(options: {
  path: string;
  region: MarkerRegion;
  lines: string[];
}): Promise<PatchResult> {
  return patchModuleRegions({ path: options.path, edits: [{ region: options.region, lines: options.lines }] });
}

/**
 * Adds entries to several regions of one generated file in a single write.
 *
 * Registering a generated module takes two regions of `AppModule`, the import
 * line and the entry in `imports`: writing one without the other produces a file
 * that compiles and never serves the route. So every region is checked and
 * applied in memory first, and the file is written once, or not at all.
 */
export async function patchModuleRegions(options: {
  path: string;
  edits: readonly RegionEdit[];
}): Promise<PatchResult> {
  const { path, edits } = options;

  let original: string;
  try {
    original = await readFile(path, "utf8");
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return {
        ok: false,
        refusal: "module-not-found",
        message: `no module file at ${path}`,
      };
    }
    throw error;
  }

  if (!isGenerated(original)) {
    return {
      ok: false,
      refusal: "not-generated",
      message: `refusing to edit ${path}: it does not carry the dev-mcp generated header, so this tool did not write it`,
    };
  }

  const applied = insertBetweenAllMarkers(original, edits);
  if (!applied.ok) {
    return {
      ok: false,
      refusal: "markers-missing",
      message: `refusing to edit ${path}: expected ${markerStart(applied.region)} and ${markerEnd(applied.region)} around the ${applied.region} list, found ${applied.missing.join(" and ")} missing`,
    };
  }

  if (!applied.changed) {
    return { ok: true, path, changed: false };
  }

  await replaceContents(path, applied.text);
  return { ok: true, path, changed: true };
}

/** Writes through a sibling temporary file so the target is either old or new. */
async function replaceContents(path: string, contents: string): Promise<void> {
  const temporary = `${path}.${process.pid}.tmp`;
  try {
    await writeFile(temporary, contents, "utf8");
    await rename(temporary, path);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
}

// Structural checks, not `instanceof`: Jest runs each file in its own VM context.
function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}
