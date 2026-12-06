#!/usr/bin/env node
import { readFileSync } from "node:fs";

type Manifest = { name: string; version: string };

const manifestUrl = new URL("../package.json", import.meta.url);
const manifest = JSON.parse(readFileSync(manifestUrl, "utf8")) as Manifest;
const argv = process.argv.slice(2);

const usage = [
  `${manifest.name} ${manifest.version}`,
  "",
  "Usage:",
  "  dev-mcp init --name <project> [--dir <path>]",
  "  dev-mcp add endpoint <document.json> [--print] [--dir <path>]",
  "",
  "Neither command is implemented yet. This release carries the package",
  "skeleton only; the plan is docs/proposals/v1-endpoint-pack.md.",
  "",
].join("\n");

if (argv.includes("--version") || argv.includes("-v")) {
  process.stdout.write(`${manifest.name} ${manifest.version}\n`);
  process.exit(0);
}

process.stdout.write(usage);
process.exit(argv.length === 0 ? 0 : 1);
