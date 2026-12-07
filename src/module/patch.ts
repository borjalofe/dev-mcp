import { readFile, rename, rm, writeFile } from "node:fs/promises";

import {
  insertBetweenMarkers,
  isGenerated,
  markerEnd,
  markerStart,
  type MarkerRegion,
} from "./markers.js";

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
  const { path, region, lines } = options;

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

  const insertion = insertBetweenMarkers(original, region, lines);
  if (!insertion.ok) {
    return {
      ok: false,
      refusal: "markers-missing",
      message: `refusing to edit ${path}: expected ${markerStart(region)} and ${markerEnd(region)} around the ${region} list, found ${insertion.missing.join(" and ")} missing`,
    };
  }

  if (!insertion.inserted) {
    return { ok: true, path, changed: false };
  }

  await replaceContents(path, insertion.text);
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
