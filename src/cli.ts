#!/usr/bin/env node
import { readFileSync } from "node:fs";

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
  "  dev-mcp add endpoint <document.json> [--print] [--dir <path>]",
  "",
  "init writes the project template set into an empty directory. Everything",
  "else is planned in docs/proposals/v1-endpoint-pack.md.",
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

process.stdout.write(usage);
process.exit(argv.length === 0 ? 0 : 1);
