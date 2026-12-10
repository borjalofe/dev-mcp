/**
 * The stdio entry: the transport an MCP client spawns.
 *
 * Nothing else may write to stdout here - the protocol owns it - so this file
 * reports nothing and the operations never print: they return their lines and the
 * tool result carries them.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";

import { createMcpServer } from "./server.js";

/** Serves the two operations over stdio until the client closes the pipe. */
export async function runStdioServer(): Promise<void> {
  await createMcpServer().connect(new StdioServerTransport());
}
