/**
 * The terminal front end: argv in, text and an exit code out.
 *
 * Nothing about the project lives here. Argument parsing turns tokens into a
 * request, the operation answers with the lines the CLI prints, and this file
 * decides where those lines go and what the shell sees. Keeping `main` a function
 * of `(argv, io)` is what lets a test drive the real CLI path and compare it with
 * an MCP tool call, instead of trusting a subprocess and a build directory.
 */

import { readFileSync } from "node:fs";

import { parseAddEndpointArgs } from "../endpoint/args.js";
import { parseInitArgs } from "../init/args.js";
import { addEndpointOperation, initOperation } from "../core/operations.js";
import { runStdioServer } from "../mcp/main.js";

type Manifest = { name: string; version: string };

/** Where the CLI writes. A test supplies its own; production passes `process`. */
export type CliIo = {
  out(text: string): void;
  err(text: string): void;
};

const manifestUrl = new URL("../../package.json", import.meta.url);
const manifest = JSON.parse(readFileSync(manifestUrl, "utf8")) as Manifest;

export const usage = [
  `${manifest.name} ${manifest.version}`,
  "",
  "Usage:",
  "  dev-mcp init --name <project> [--dir <path>] [--version-header <header>]",
  "  dev-mcp add endpoint <document.json> [--dir <path>] [--print]",
  "  dev-mcp serve",
  "",
  "init writes the project template set into an empty directory.",
  "",
  "add endpoint writes the controller, use case, port, in-memory adapter, typed",
  "errors and e2e test for one endpoint document into a project init created, and",
  "registers the route between the module markers. --print reports every file it",
  "would write and every entry it would add, refuses what a real run refuses, and",
  "writes nothing. The four patterns are specified in",
  "docs/proposals/v1-endpoint-pack.md; this build emits individual-query.",
  "",
  "serve runs the same two operations as MCP tools over stdio, for an MCP client.",
  "",
].join("\n");

/** Runs one CLI invocation and answers the exit code it earned. */
export async function main(argv: readonly string[], io: CliIo): Promise<number> {
  if (argv.includes("--version") || argv.includes("-v")) {
    io.out(`${manifest.name} ${manifest.version}\n`);
    return 0;
  }

  const [command, ...rest] = argv;

  if (command === "init") {
    const parsed = parseInitArgs(rest);
    if (!parsed.ok) {
      io.err(`dev-mcp init: ${parsed.message}\n\n${usage}`);
      return 2;
    }

    const outcome = await initOperation(parsed.args);
    if (!outcome.ok) {
      io.err(`dev-mcp init: ${join(outcome.lines)}`);
      return outcome.exitCode;
    }

    io.out(join(outcome.lines));
    return 0;
  }

  if (command === "add") {
    const [subject, ...endpointArgs] = rest;
    if (subject !== "endpoint") {
      io.err(`dev-mcp add: ${subject ?? "a subject"} is not planned, and endpoint is\n\n${usage}`);
      return 2;
    }

    const parsed = parseAddEndpointArgs(endpointArgs);
    if (!parsed.ok) {
      io.err(`dev-mcp add endpoint: ${parsed.message}\n\n${usage}`);
      return 2;
    }

    const outcome = await addEndpointOperation(parsed.args);
    if (!outcome.ok) {
      io.err(`dev-mcp add endpoint: ${join(outcome.lines)}`);
      return outcome.exitCode;
    }

    io.out(join(outcome.lines));
    return 0;
  }

  if (command === "serve") {
    await runStdioServer();
    return 0;
  }

  io.out(usage);
  return argv.length === 0 ? 0 : 1;
}

/**
 * The lines carry their own trailing newline as an empty last element, so joining
 * and writing is all a caller has to do; `--print` and a real run both end their
 * report the same way.
 */
function join(lines: readonly string[]): string {
  return lines.join("\n");
}
