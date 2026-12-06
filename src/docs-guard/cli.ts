#!/usr/bin/env node
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { evaluate } from "./rule.js";

type Options = { files: string; body: string };

/**
 * The three effects this entry point has, injected so the entry point can run
 * in process. The defaults are the real filesystem and the real streams; a test
 * supplies its own and never spawns a child or builds first.
 */
export type GuardStreams = {
  readonly readFile: (path: string) => string;
  readonly writeOut: (text: string) => void;
  readonly writeErr: (text: string) => void;
};

const USAGE = "usage: dev-mcp-docs-guard --files <changed-files.txt> [--body <pull-request-body.md>]\n";

export const EXIT_OK = 0;
export const EXIT_FAILED = 1;
export const EXIT_USAGE = 2;

const defaultStreams: GuardStreams = {
  readFile: (path) => readFileSync(path, "utf8"),
  writeOut: (text) => {
    process.stdout.write(text);
  },
  writeErr: (text) => {
    process.stderr.write(text);
  },
};

function parseArgs(argv: readonly string[]): Options | undefined {
  const options: Partial<Options> = {};

  for (let index = 0; index < argv.length; index += 1) {
    const flag = argv[index];
    const value = argv[index + 1];

    if (value === undefined) {
      return undefined;
    }

    if (flag === "--files") {
      options.files = value;
      index += 1;
    } else if (flag === "--body") {
      options.body = value;
      index += 1;
    } else {
      return undefined;
    }
  }

  if (options.files === undefined) {
    return undefined;
  }

  return { files: options.files, body: options.body ?? "" };
}

/** One line, whatever the underlying error carried. */
function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const collapsed = message.replace(/\s+/gu, " ").trim();

  return collapsed === "" ? "the reason is unknown" : collapsed;
}

type ReadInput =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly line: string };

function readInput(
  flag: "--files" | "--body",
  path: string,
  streams: GuardStreams,
): ReadInput {
  try {
    return { ok: true, text: streams.readFile(path) };
  } catch (error) {
    return { ok: false, line: `docs-guard: cannot read ${flag} path "${path}": ${describeError(error)}` };
  }
}

/**
 * The whole entry point, as a function of its arguments and its streams.
 * Exit codes: 0 the rule passed, 1 the rule failed, 2 the invocation or one of
 * its inputs is unusable. An unreadable input is a usage error, never a rule
 * failure, because a stack trace and exit 1 would be indistinguishable from a
 * genuine documentation failure.
 */
export function run(argv: readonly string[], overrides: Partial<GuardStreams> = {}): number {
  const streams: GuardStreams = { ...defaultStreams, ...overrides };
  const options = parseArgs(argv);

  if (options === undefined) {
    streams.writeErr(USAGE);
    return EXIT_USAGE;
  }

  const files = readInput("--files", options.files, streams);
  if (!files.ok) {
    streams.writeErr(`${files.line}\n`);
    return EXIT_USAGE;
  }

  let pullRequestBody = "";
  if (options.body !== "") {
    const body = readInput("--body", options.body, streams);
    if (!body.ok) {
      streams.writeErr(`${body.line}\n`);
      return EXIT_USAGE;
    }
    pullRequestBody = body.text;
  }

  const decision = evaluate({
    changedFiles: files.text.split("\n"),
    pullRequestBody,
  });

  if (decision.ok) {
    streams.writeOut(`docs-guard: ${decision.reason}\n`);
    return EXIT_OK;
  }

  streams.writeErr(`docs-guard: ${decision.reason}\n`);
  return EXIT_FAILED;
}

function isEntryPoint(): boolean {
  const entry = process.argv[1];
  if (entry === undefined) {
    return false;
  }

  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  process.exit(run(process.argv.slice(2)));
}
