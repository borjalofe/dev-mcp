#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { evaluate } from "./rule.js";

type Options = { files: string; body: string };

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

function readLines(path: string): string[] {
  return readFileSync(path, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "");
}

function main(argv: readonly string[]): number {
  const options = parseArgs(argv);

  if (options === undefined) {
    process.stderr.write(
      "usage: dev-mcp-docs-guard --files <changed-files.txt> [--body <pull-request-body.md>]\n",
    );
    return 2;
  }

  const decision = evaluate({
    changedFiles: readLines(options.files),
    pullRequestBody: options.body === "" ? "" : readFileSync(options.body, "utf8"),
  });

  if (decision.ok) {
    process.stdout.write(`docs-guard: ${decision.reason}\n`);
    return 0;
  }

  process.stderr.write(`docs-guard: ${decision.reason}\n`);
  return 1;
}

process.exit(main(process.argv.slice(2)));
