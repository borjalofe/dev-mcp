/**
 * The two operations, as MCP tools.
 *
 * A tool is the CLI option set with names instead of dashes: `--name` becomes
 * `name`, the positional document becomes `documentPath`, `--dir` and `--print`
 * stay. The rules are not restated - the name and header patterns come from the
 * argument parser, and the defaults come from the same constants - because a
 * schema that drifts from the parser would validate a call the CLI would refuse.
 *
 * A tool result is the report the CLI prints, as text: same words, same order,
 * same paths. A refusal arrives as an error result carrying the same sentence, so
 * a client that surfaces the message surfaces what a terminal user would read.
 */

import { readFileSync } from "node:fs";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

import { addEndpointOperation, initOperation } from "../core/operations.js";
import { DEFAULT_VERSION_HEADER, HEADER_NAME, PACKAGE_NAME } from "../init/args.js";

type Manifest = { name: string; version: string };

const manifestUrl = new URL("../../package.json", import.meta.url);

const READ_ROOT = "Project root the files are written into; a relative path resolves against the server's working directory.";
const VERSION_HEADER = `HTTP header the generated version guard requires; "${DEFAULT_VERSION_HEADER}" unless given.`;

/** A tool answers with the CLI's report, or with the CLI's refusal as an error. */
function report(lines: readonly string[]) {
  return { content: [{ type: "text" as const, text: lines.join("\n") }] };
}

function refusal(lines: readonly string[]) {
  return { isError: true, content: [{ type: "text" as const, text: lines.join("\n") }] };
}

/** Builds the server with both tools registered; the caller owns the transport. */
export function createMcpServer(): McpServer {
  const manifest = JSON.parse(readFileSync(manifestUrl, "utf8")) as Manifest;
  const server = new McpServer({ name: manifest.name, version: manifest.version });

  server.registerTool(
    "init",
    {
      title: "Create a NestJS project",
      description:
        "Writes the project template set into an empty directory: app module, version guard, " +
        "error types, pagination, health check, tests and build configuration. Refuses a " +
        "directory that already holds a package.json or anything but git metadata.",
      inputSchema: {
        name: z
          .string()
          .regex(
            PACKAGE_NAME,
            "use lowercase letters, digits, dot, dash or underscore, starting with a letter or digit",
          )
          .describe("Package name of the project being created."),
        dir: z.string().default(".").describe(READ_ROOT),
        versionHeader: z
          .string()
          .regex(HEADER_NAME, "not a valid HTTP header name")
          .default(DEFAULT_VERSION_HEADER)
          .describe(VERSION_HEADER),
      },
    },
    async ({ name, dir, versionHeader }) => {
      const outcome = await initOperation({ name, dir, versionHeader });
      return outcome.ok ? report(outcome.lines) : refusal(outcome.lines);
    },
  );

  server.registerTool(
    "add_endpoint",
    {
      title: "Emit one endpoint",
      description:
        "Reads an endpoint document, validates it, and writes the controller, use case, port, " +
        "in-memory adapter, typed errors and e2e test for it into a project that init created, " +
        "registering the route between the module markers. With print, answers the same plan " +
        "and the same refusals without writing anything.",
      inputSchema: {
        documentPath: z
          .string()
          .describe("Path to the endpoint document; the server reads it, the caller does not."),
        dir: z.string().default(".").describe(READ_ROOT),
        print: z
          .boolean()
          .default(false)
          .describe("Report the plan instead of writing it; nothing on disk changes."),
      },
    },
    async ({ documentPath, dir, print }) => {
      const outcome = await addEndpointOperation({ documentPath, dir, print });
      return outcome.ok ? report(outcome.lines) : refusal(outcome.lines);
    },
  );

  return server;
}
