/**
 * The two things this package does, independent of who asks for them.
 *
 * A front end decides what the caller meant - argv tokens in a terminal, a tool
 * call over MCP - and how a failure is communicated: an exit code and a usage
 * block, or a tool result marked as an error. What happens to the project, and
 * the words that describe it, live here. Two front ends that formatted their own
 * report would drift, and the drift would show up as a tool that says it wrote
 * a file the CLI would have refused.
 *
 * Every outcome carries `lines`, which are the exact bytes the CLI writes: the
 * list always ends with an empty element, so joining it yields one trailing
 * newline and a caller never has to add punctuation to someone else's sentence. A successful
 * operation also carries its listing, so a machine consumer does not have to
 * parse the report.
 */

import { readFile } from "node:fs/promises";

import { loadEndpointDocument } from "../contract/load.js";
import { formatViolation } from "../contract/violation.js";
import { printEndpointPlan } from "../endpoint/print.js";
import { runAddEndpoint } from "../endpoint/run.js";
import { runInit } from "../init/run.js";

/** A package name, a destination and the header its version guard will require. */
export type InitRequest = {
  name: string;
  /** Project root, as the caller spelled it; it appears in the report and the paths. */
  dir: string;
  versionHeader: string;
};

export type InitOutcome =
  | {
      ok: true;
      dir: string;
      /** Project-relative paths, in the order they were created. */
      written: string[];
      lines: string[];
    }
  | { ok: false; exitCode: 1; lines: string[] };

/** An endpoint document to read, the project to emit into, and whether to only report. */
export type AddEndpointRequest = {
  /** Path to the endpoint document, read by the operation, never by the caller. */
  documentPath: string;
  dir: string;
  /** Report the plan instead of writing it. */
  print: boolean;
};

export type AddEndpointOutcome =
  | {
      ok: true;
      dir: string;
      printed: boolean;
      written: string[];
      patched: string[];
      unchanged: string[];
      lines: string[];
    }
  | {
      ok: false;
      /**
       * `2` is the CLI's usage and unreadable-input code, `1` is a refusal. A
       * tool caller ignores it and reports the failure; the CLI's exit code is
       * part of its contract and stays here so both front ends agree on it.
       */
      exitCode: 1 | 2;
      lines: string[];
    };

/** Creates the project template set in `request.dir`. */
export async function initOperation(request: InitRequest): Promise<InitOutcome> {
  const result = await runInit(
    { name: request.name, versionHeader: request.versionHeader },
    { dir: request.dir },
  );

  if (!result.ok) {
    return { ok: false, exitCode: 1, lines: [result.message, ""] };
  }

  return {
    ok: true,
    dir: request.dir,
    written: result.written,
    lines: [
      `created ${result.written.length} files in ${request.dir}`,
      ...result.written.map((file) => `  ${file}`),
      "",
      "Next: npm install, then npm run typecheck and npm test.",
      "",
    ],
  };
}

/** Reads `request.documentPath` and emits the endpoint it describes into the project. */
export async function addEndpointOperation(
  request: AddEndpointRequest,
): Promise<AddEndpointOutcome> {
  let text: string;
  try {
    text = await readFile(request.documentPath, "utf8");
  } catch (error) {
    return {
      ok: false,
      exitCode: 2,
      lines: [`cannot read ${request.documentPath}: ${reasonOf(error)}`, ""],
    };
  }

  const loaded = loadEndpointDocument(text);
  if (!loaded.ok) {
    return {
      ok: false,
      exitCode: 1,
      lines: [
        `${request.documentPath} is not a valid endpoint document`,
        ...loaded.violations.map((violation) => `  ${formatViolation(violation)}`),
        "",
      ],
    };
  }

  if (request.print) {
    const printed = await printEndpointPlan(loaded.document, { dir: request.dir });
    if (!printed.ok) {
      return { ok: false, exitCode: 1, lines: [printed.message, ""] };
    }

    return {
      ok: true,
      dir: request.dir,
      printed: true,
      written: [],
      patched: [],
      unchanged: [],
      lines: [...printed.lines, ""],
    };
  }

  const result = await runAddEndpoint(loaded.document, { dir: request.dir });
  if (!result.ok) {
    return { ok: false, exitCode: 1, lines: [result.message, ""] };
  }

  return {
    ok: true,
    dir: request.dir,
    printed: false,
    written: result.written,
    patched: result.patched,
    unchanged: result.unchanged,
    lines: [
      `wrote ${result.written.length} files, patched ${result.patched.length}, ` +
        `unchanged ${result.unchanged.length} in ${request.dir}`,
      ...result.written.map((file) => `  written ${file}`),
      ...result.patched.map((file) => `  patched ${file}`),
      ...result.unchanged.map((file) => `  unchanged ${file}`),
      "",
      "Next: npm run typecheck and npm test.",
      "",
    ],
  };
}

/**
 * The message a thrown value carries, without asking which realm made it: a
 * `node:fs` error reaching code that runs in another realm is not an instance of
 * that realm's `Error`, and the sentence would gain a "Error: " it never had.
 */
function reasonOf(error: unknown): string {
  if (typeof error === "object" && error !== null && "message" in error) {
    const message = (error as { message: unknown }).message;
    if (typeof message === "string") {
      return message;
    }
  }
  return String(error);
}
