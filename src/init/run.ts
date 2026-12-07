import { copyFile, mkdir, mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import nodePlop from "node-plop";

import { EMITTED_PATHS, TEMPLATES_ROOT } from "./plan.js";

/** What the generator needs to know. Everything else is fixed by the template set. */
export type InitAnswers = {
  /** Package name of the project being created; also the folder name it suggests. */
  name: string;
  /** Header the generated version guard requires. */
  versionHeader: string;
};

export type InitRefusal =
  | "destination-not-empty"
  | "package-json-exists"
  | "template-failed";

export type InitResult =
  | { ok: true; written: string[] }
  | { ok: false; refusal: InitRefusal; message: string };

type Preflight = { ok: false; refusal: InitRefusal; message: string } | undefined;

/**
 * Creates the project template set in `options.dir`.
 *
 * Generation happens in a staging directory and is copied into place only after
 * the destination passed pre-flight, so a refusal never leaves a half-written
 * project behind. Git metadata is not content: a destination whose only entry is
 * `.git` counts as empty, because that is what a fresh `git init` leaves.
 */
export async function runInit(
  answers: InitAnswers,
  options: { dir: string },
): Promise<InitResult> {
  const destination = resolve(options.dir);

  const refusal = await preflight(destination);
  if (refusal !== undefined) {
    return refusal;
  }

  const staging = await mkdtemp(join(tmpdir(), "dev-mcp-init-"));
  try {
    const staged = await stage(answers, staging);

    const createdDestination = await ensureDirectory(destination);
    const written: string[] = [];
    try {
      for (const file of staged) {
        const target = join(destination, file);
        await mkdir(dirname(target), { recursive: true });
        await copyFile(join(staging, file), target);
        written.push(file);
      }
    } catch (error) {
      await rollBack(destination, written, createdDestination);
      return {
        ok: false,
        refusal: "template-failed",
        message: `could not write the generated tree: ${messageOf(error)}`,
      };
    }

    return { ok: true, written: [...written].sort() };
  } catch (error) {
    return {
      ok: false,
      refusal: "template-failed",
      message: `could not render the template set: ${messageOf(error)}`,
    };
  } finally {
    await rm(staging, { recursive: true, force: true });
  }
}

async function preflight(destination: string): Promise<Preflight> {
  let entries: string[];
  try {
    entries = await readdir(destination);
  } catch (error) {
    if (errorCode(error) === "ENOENT") {
      return undefined;
    }
    throw error;
  }

  const content = entries.filter((entry) => entry !== ".git").sort();

  if (content.includes("package.json")) {
    return {
      ok: false,
      refusal: "package-json-exists",
      message: `refusing to write into ${destination}: package.json already exists, so this is an existing project`,
    };
  }
  if (content.length > 0) {
    return {
      ok: false,
      refusal: "destination-not-empty",
      message: `refusing to write into ${destination}: it is not empty (${content.join(", ")})`,
    };
  }
  return undefined;
}

/** Renders the template set into the staging directory and lists what it produced. */
async function stage(answers: InitAnswers, staging: string): Promise<string[]> {
  const plop = await nodePlop(undefined, { destBasePath: staging, force: false });

  plop.setGenerator("init", {
    description: "NestJS REST project with a version guard, a health surface and one error shape",
    prompts: [],
    actions: EMITTED_PATHS.map((path) => ({
      type: "add" as const,
      path,
      templateFile: join(TEMPLATES_ROOT, `${path}.hbs`),
    })),
  });

  const result = await plop.getGenerator("init").runActions({ ...answers });

  if (result.failures.length > 0) {
    const reasons = result.failures.map((failure) => `${failure.path}: ${failure.error}`).join("; ");
    throw new Error(reasons);
  }

  return result.changes.map((change) => change.path.replace(/^\/+/, "")).sort();
}

/** Creates the destination, reporting whether this call made it. */
async function ensureDirectory(destination: string): Promise<boolean> {
  try {
    await mkdir(destination, { recursive: true });
    return true;
  } catch (error) {
    if (errorCode(error) === "EEXIST") {
      return false;
    }
    throw error;
  }
}

async function rollBack(destination: string, written: string[], created: boolean): Promise<void> {
  for (const file of written) {
    await rm(join(destination, file), { force: true });
  }
  if (created) {
    await rm(destination, { recursive: true, force: true });
  }
}

// Structural checks, not `instanceof`: Jest runs each file in its own VM context, so
// a filesystem error built by Node does not share the Error prototype a test sees.
function errorCode(error: unknown): string | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }
  const code = (error as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
}

function messageOf(error: unknown): string {
  if (typeof error === "object" && error !== null) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === "string") {
      return message;
    }
  }
  return String(error);
}
