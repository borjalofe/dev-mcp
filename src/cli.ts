#!/usr/bin/env node
/**
 * The binary. Everything it used to do moved into `main`, which returns an exit
 * code instead of calling `process.exit` from four places: a test can now drive
 * the real CLI path with its own streams, and an MCP server that wants the same
 * two operations does not have to reach through a terminal front end.
 */

import { main } from "./cli/main.js";

process.exitCode = await main(process.argv.slice(2), {
  out: (text) => process.stdout.write(text),
  err: (text) => process.stderr.write(text),
});
