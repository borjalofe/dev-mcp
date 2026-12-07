#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";

import { loadEndpointDocument } from "./contract/load.js";
import { formatViolation } from "./contract/violation.js";
import { parseAddEndpointArgs } from "./endpoint/args.js";
import { ENDPOINT_MODULE_TEMPLATE, ERROR_STATUS_FILE, PROJECT_MODULE, planEndpointFiles } from "./endpoint/plan.js";
import { runAddEndpoint } from "./endpoint/run.js";
import { buildView } from "./endpoint/view.js";
import { parseInitArgs } from "./init/args.js";
import { runInit } from "./init/run.js";

type Manifest = { name: string; version: string };

const manifestUrl = new URL("../package.json", import.meta.url);
const manifest = JSON.parse(readFileSync(manifestUrl, "utf8")) as Manifest;
const argv = process.argv.slice(2);

const usage = [
  `${manifest.name} ${manifest.version}`,
  "",
  "Usage:",
  "  dev-mcp init --name <project> [--dir <path>] [--version-header <header>]",
  "  dev-mcp add endpoint <document.json> [--dir <path>] [--print]",
  "",
  "init writes the project template set into an empty directory.",
  "",
  "add endpoint writes the controller, use case, port, in-memory adapter, typed",
  "errors and e2e test for one endpoint document into a project init created, and",
  "registers the route between the module markers. --print lists the files it",
  "would write and writes nothing. The four patterns are specified in",
  "docs/proposals/v1-endpoint-pack.md; this build emits individual-query.",
  "",
].join("\n");

if (argv.includes("--version") || argv.includes("-v")) {
  process.stdout.write(`${manifest.name} ${manifest.version}\n`);
  process.exit(0);
}

const [command, ...rest] = argv;

if (command === "init") {
  const parsed = parseInitArgs(rest);
  if (!parsed.ok) {
    process.stderr.write(`dev-mcp init: ${parsed.message}\n\n${usage}`);
    process.exit(2);
  }

  const result = await runInit(parsed.args, { dir: parsed.args.dir });
  if (!result.ok) {
    process.stderr.write(`dev-mcp init: ${result.message}\n`);
    process.exit(1);
  }

  const lines = [
    `created ${result.written.length} files in ${parsed.args.dir}`,
    ...result.written.map((file) => `  ${file}`),
    "",
    "Next: npm install, then npm run typecheck and npm test.",
    "",
  ];
  process.stdout.write(lines.join("\n"));
  process.exit(0);
}

if (command === "add") {
  const [subject, ...endpointArgs] = rest;
  if (subject !== "endpoint") {
    process.stderr.write(`dev-mcp add: ${subject ?? "a subject"} is not planned, and endpoint is\n\n${usage}`);
    process.exit(2);
  }

  const parsed = parseAddEndpointArgs(endpointArgs);
  if (!parsed.ok) {
    process.stderr.write(`dev-mcp add endpoint: ${parsed.message}\n\n${usage}`);
    process.exit(2);
  }

  let text: string;
  try {
    text = await readFile(parsed.args.documentPath, "utf8");
  } catch (error) {
    process.stderr.write(
      `dev-mcp add endpoint: cannot read ${parsed.args.documentPath}: ${reasonOf(error)}\n`,
    );
    process.exit(2);
  }

  const loaded = loadEndpointDocument(text);
  if (!loaded.ok) {
    const lines = [
      `dev-mcp add endpoint: ${parsed.args.documentPath} is not a valid endpoint document`,
      ...loaded.violations.map((violation) => `  ${formatViolation(violation)}`),
      "",
    ];
    process.stderr.write(lines.join("\n"));
    process.exit(1);
  }

  if (parsed.args.print) {
    const built = buildView(loaded.document);
    if (!built.ok) {
      process.stderr.write(`dev-mcp add endpoint: ${built.message}\n`);
      process.exit(1);
    }
    const planned = planEndpointFiles(built.view);
    const moduleFile = planned.find((file) => file.template === ENDPOINT_MODULE_TEMPLATE);
    const lines = [
      `${planned.length} files for ${loaded.document.endpoint.operationId}:`,
      ...planned.map((file) => `  ${file.path} <- ${file.template}`),
      "",
      "plus entries in three files the project already has:",
      `  ${moduleFile?.path ?? `src/${built.view.moduleName}/${built.view.moduleName}.module.ts`} (the controller and the provider)`,
      `  ${ERROR_STATUS_FILE} (the code-to-status pairs)`,
      `  ${PROJECT_MODULE} (the import and the registration)`,
      "",
    ];
    process.stdout.write(lines.join("\n"));
    process.exit(0);
  }

  const result = await runAddEndpoint(loaded.document, { dir: parsed.args.dir });
  if (!result.ok) {
    process.stderr.write(`dev-mcp add endpoint: ${result.message}\n`);
    process.exit(1);
  }

  const lines = [
    `wrote ${result.written.length} files, patched ${result.patched.length}, unchanged ${result.unchanged.length} in ${parsed.args.dir}`,
    ...result.written.map((file) => `  written ${file}`),
    ...result.patched.map((file) => `  patched ${file}`),
    ...result.unchanged.map((file) => `  unchanged ${file}`),
    "",
    "Next: npm run typecheck and npm test.",
    "",
  ];
  process.stdout.write(lines.join("\n"));
  process.exit(0);
}

process.stdout.write(usage);
process.exit(argv.length === 0 ? 0 : 1);

function reasonOf(error: unknown): string {
  if (error instanceof Error) {
    return error.message;
  }
  return String(error);
}
