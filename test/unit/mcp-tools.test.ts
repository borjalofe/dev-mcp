/**
 * The CLI and the MCP server against the same document.
 *
 * The server is reached the way a client reaches it - `Client` over a transport,
 * `tools/list`, `tools/call` - so what these tests compare is protocol answers,
 * not functions the test called directly. The other side is `main`, the CLI's own
 * path, with its streams captured; the binary around it only forwards them.
 *
 * The transport is the SDK's in-memory pair because the stdio entry cannot be
 * spawned from TypeScript under jest. The stdio entry itself is exercised by hand
 * against a built `dist`; what it adds over this test is a pipe, not behavior.
 */

import { createHash } from "node:crypto";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

import { main, usage } from "../../src/cli/main.js";
import { parseAddEndpointArgs } from "../../src/endpoint/args.js";
import {
  DEFAULT_VERSION_HEADER,
  HEADER_NAME,
  PACKAGE_NAME,
  parseInitArgs,
} from "../../src/init/args.js";
import { createMcpServer } from "../../src/mcp/server.js";

const examples = resolve(dirname(fileURLToPath(import.meta.url)), "../../docs/proposals/examples/v1");
const documentPath = resolve(examples, "get-product.endpoint.json");

type Answer = { text: string; isError: boolean };

type Session = {
  call(name: string, args: Record<string, unknown>): Promise<Answer>;
  tools(): Promise<ToolList>;
  close(): Promise<void>;
};

type ToolList = {
  tools: {
    name: string;
    description?: string;
    inputSchema: {
      type: string;
      properties?: Record<string, { type?: string; default?: unknown; pattern?: string }>;
      required?: string[];
    };
  }[];
};

/** An MCP client connected to a freshly built server, over a linked pair. */
async function session(): Promise<Session> {
  const server = createMcpServer();
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "dev-mcp-test", version: "0.0.0" });
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  return {
    async call(name, args) {
      const result = await client.callTool({ name, arguments: args });
      const content = (result as { content?: { type: string; text?: string }[] }).content ?? [];
      return {
        text: content.map((part) => part.text ?? "").join(""),
        isError: (result as { isError?: boolean }).isError === true,
      };
    },
    async tools() {
      return (await client.listTools()) as ToolList;
    },
    async close() {
      await client.close();
      await server.close();
    },
  };
}

/** Runs the CLI path with captured streams, as the binary would. */
async function cli(argv: string[]): Promise<{ code: number; out: string; err: string }> {
  const out: string[] = [];
  const err: string[] = [];
  const code = await main(argv, {
    out: (text) => out.push(text),
    err: (text) => err.push(text),
  });
  return { code, out: out.join(""), err: err.join("") };
}

/**
 * Every file under `root` with the hash of its bytes, so a write cannot hide. A
 * root that does not exist holds nothing; a refused run leaves no directory at all.
 */
async function snapshot(root: string): Promise<string[]> {
  const entries = await readdir(root, { recursive: true, withFileTypes: true }).catch(
    (error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") {
        return [];
      }
      throw error;
    },
  );
  const files = entries
    .filter((entry) => entry.isFile())
    .map((entry) => resolve(entry.parentPath, entry.name).slice(root.length + 1))
    .sort();

  const lines: string[] = [];
  for (const file of files) {
    const digest = createHash("sha256").update(await readFile(join(root, file))).digest("hex");
    lines.push(`${file} ${digest}`);
  }
  return lines;
}

/** The two roots have different names; the reports have to say the same thing. */
function normalize(text: string, root: string): string {
  return text.split(root).join("<root>");
}

const PREFIX_ADD = "dev-mcp add endpoint: ";

describe("the MCP tools and the CLI", () => {
  let roots: string[] = [];

  async function root(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "dev-mcp-mcp-"));
    roots.push(dir);
    return dir;
  }

  afterEach(async () => {
    for (const dir of roots) {
      await rm(dir, { recursive: true, force: true });
    }
    roots = [];
  });

  it("answers init with the report and the tree the CLI creates", async () => {
    const base = await root();
    const overMcp = join(base, "mcp");
    const overCli = join(base, "cli");
    const client = await session();

    try {
      const answer = await client.call("init", { name: "product-api", dir: overMcp });
      const printed = await cli(["init", "--name", "product-api", "--dir", overCli]);

      expect(answer.isError).toBe(false);
      expect(printed.code).toBe(0);
      expect(normalize(answer.text, overMcp)).toBe(normalize(printed.out, overCli));

      const tree = await snapshot(overMcp);
      expect(tree).toHaveLength(21);
      expect(tree).toEqual(await snapshot(overCli));
      expect(tree[0]).toMatch(/^README\.md [0-9a-f]{64}$/);
    } finally {
      await client.close();
    }
  });

  it("answers add_endpoint with the report and the writes the CLI makes", async () => {
    const base = await root();
    const overMcp = join(base, "mcp");
    const overCli = join(base, "cli");
    const client = await session();

    try {
      await client.call("init", { name: "product-api", dir: overMcp });
      await cli(["init", "--name", "product-api", "--dir", overCli]);

      const answer = await client.call("add_endpoint", { documentPath, dir: overMcp });
      const printed = await cli(["add", "endpoint", documentPath, "--dir", overCli]);

      expect(answer.isError).toBe(false);
      expect(printed.code).toBe(0);
      expect(answer.text).toContain("wrote 9 files, patched 2, unchanged 0 in ");
      expect(normalize(answer.text, overMcp)).toBe(normalize(printed.out, overCli));
      expect(await snapshot(overMcp)).toEqual(await snapshot(overCli));
    } finally {
      await client.close();
    }
  });

  it("answers --print with the plan the CLI reports, and writes nothing", async () => {
    const base = await root();
    const overMcp = join(base, "mcp");
    const overCli = join(base, "cli");
    const client = await session();

    try {
      await client.call("init", { name: "product-api", dir: overMcp });
      await cli(["init", "--name", "product-api", "--dir", overCli]);
      const before = await snapshot(overMcp);

      const answer = await client.call("add_endpoint", {
        documentPath,
        dir: overMcp,
        print: true,
      });
      const printed = await cli(["add", "endpoint", documentPath, "--dir", overCli, "--print"]);

      expect(answer.isError).toBe(false);
      expect(answer.text).toContain("--print wrote nothing.");
      expect(normalize(answer.text, overMcp)).toBe(normalize(printed.out, overCli));
      expect(await snapshot(overMcp)).toEqual(before);
      expect(await snapshot(overCli)).toEqual(before);
    } finally {
      await client.close();
    }
  });

  it("refuses what the CLI refuses, in the same words", async () => {
    const base = await root();
    const overMcp = join(base, "mcp");
    const overCli = join(base, "cli");
    const client = await session();

    try {
      // A directory that is not a generated project: both front ends say so.
      const answer = await client.call("add_endpoint", { documentPath, dir: overMcp });
      const printed = await cli(["add", "endpoint", documentPath, "--dir", overCli]);

      expect(answer.isError).toBe(true);
      expect(printed.code).toBe(1);
      expect(printed.err.startsWith(PREFIX_ADD)).toBe(true);
      expect(normalize(printed.err.slice(PREFIX_ADD.length), overCli)).toBe(
        normalize(answer.text, overMcp),
      );
      expect(await snapshot(overMcp)).toEqual([]);
      expect(await snapshot(overCli)).toEqual([]);
    } finally {
      await client.close();
    }
  });

  it("reports an invalid document the way the CLI reports it", async () => {
    const base = await root();
    const project = join(base, "project");
    const broken = join(base, "broken.json");
    await writeFile(broken, JSON.stringify({ operationId: "getProduct" }), "utf8");
    const client = await session();

    try {
      await client.call("init", { name: "product-api", dir: project });

      const answer = await client.call("add_endpoint", { documentPath: broken, dir: project });
      const printed = await cli(["add", "endpoint", broken, "--dir", project]);

      expect(answer.isError).toBe(true);
      expect(printed.code).toBe(1);
      expect(answer.text).toContain("is not a valid endpoint document");
      expect(printed.err.slice(PREFIX_ADD.length)).toBe(answer.text);
    } finally {
      await client.close();
    }
  });
});

describe("the CLI report before the two front ends shared one module", () => {
  let roots: string[] = [];

  async function root(): Promise<string> {
    const dir = await mkdtemp(join(tmpdir(), "dev-mcp-cli-"));
    roots.push(dir);
    return dir;
  }

  afterEach(async () => {
    for (const dir of roots) {
      await rm(dir, { recursive: true, force: true });
    }
    roots = [];
  });

  it("answers the version, the usage and the argument errors as it did", async () => {
    const base = await root();
    const app = join(base, "app");
    const manifest = JSON.parse(
      await readFile(new URL("../../package.json", import.meta.url), "utf8"),
    ) as { name: string; version: string };

    expect(await cli(["--version"])).toEqual({
      code: 0,
      out: `${manifest.name} ${manifest.version}\n`,
      err: "",
    });
    expect(await cli([])).toEqual({ code: 0, out: usage, err: "" });

    // The one documented change to the CLI's output: the usage block names the
    // command that serves the same two operations over MCP.
    expect(usage).toContain("  dev-mcp serve");
    expect(usage).toContain("serve runs the same two operations as MCP tools over stdio");
    expect(await cli(["wat"])).toEqual({ code: 1, out: usage, err: "" });
    expect(await cli(["init", "--name", "Bad_Name"])).toEqual({
      code: 2,
      out: "",
      err:
        'dev-mcp init: "Bad_Name" is not a valid package name: ' +
        `use lowercase letters, digits, dot, dash or underscore\n\n${usage}`,
    });
    expect(await cli(["add", "feature", "product"])).toEqual({
      code: 2,
      out: "",
      err: `dev-mcp add: feature is not planned, and endpoint is\n\n${usage}`,
    });
    expect(await cli(["add", "endpoint"])).toEqual({
      code: 2,
      out: "",
      err: `dev-mcp add endpoint: a document path is required: add endpoint <document.json>\n\n${usage}`,
    });
    expect(await cli(["add", "endpoint", join(base, "nope.json")])).toEqual({
      code: 2,
      out: "",
      err:
        `${PREFIX_ADD}cannot read ${join(base, "nope.json")}: ` +
        `ENOENT: no such file or directory, open '${join(base, "nope.json")}'\n`,
    });

    const created = await cli(["init", "--name", "product-api", "--dir", app]);
    expect(created.code).toBe(0);
    expect(created.err).toBe("");
    expect(normalize(created.out, app)).toBe(
      [
        "created 21 files in <root>",
        "  README.md",
        "  jest.config.js",
        "  package.json",
        "  src/app.module.ts",
        "  src/common/errors/domain-error.filter.ts",
        "  src/common/errors/domain-error.ts",
        "  src/common/errors/error-body.ts",
        "  src/common/errors/error-status.ts",
        "  src/common/http/container.ts",
        "  src/common/http/pagination.ts",
        "  src/health/health.controller.ts",
        "  src/health/health.module.ts",
        "  src/main.ts",
        "  src/version/version-exempt.decorator.ts",
        "  src/version/version.constants.ts",
        "  src/version/version.guard.ts",
        "  test/smoke.e2e-spec.ts",
        "  test/unit/pagination.spec.ts",
        "  test/unit/version.guard.spec.ts",
        "  tsconfig.build.json",
        "  tsconfig.json",
        "",
        "Next: npm install, then npm run typecheck and npm test.",
        "",
      ].join("\n"),
    );
  });
});

describe("the tool schemas against the CLI options", () => {
  let client: Session;

  beforeAll(async () => {
    client = await session();
  });

  afterAll(async () => {
    await client.close();
  });

  it("offers exactly the two operations, named for what they do", async () => {
    const listed = await client.tools();
    expect(listed.tools.map((tool) => tool.name).sort()).toEqual(["add_endpoint", "init"]);
    for (const tool of listed.tools) {
      expect(tool.description?.length ?? 0).toBeGreaterThan(40);
    }
  });

  it("mirrors init's --name, --dir and --version-header field by field", async () => {
    const listed = await client.tools();
    const init = listed.tools.find((tool) => tool.name === "init");
    const properties = init?.inputSchema.properties ?? {};
    const parsed = parseInitArgs(["--name", "product-api"]);

    expect(Object.keys(properties).sort()).toEqual(["dir", "name", "versionHeader"]);
    expect(init?.inputSchema.required).toEqual(["name"]);

    expect(properties.name?.type).toBe("string");
    expect(properties.dir?.type).toBe("string");
    expect(properties.versionHeader?.type).toBe("string");
    // Both patterns are the parser's, so the schema refuses and accepts the same
    // names and headers the CLI does.
    expect(properties.name?.pattern).toBe(PACKAGE_NAME.source);
    expect(properties.versionHeader?.pattern).toBe(HEADER_NAME.source);

    if (!parsed.ok) {
      throw new Error(`the CLI refused what the schema accepts: ${parsed.message}`);
    }
    // The same two defaults, read from the parser rather than restated here.
    expect(properties.dir?.default).toBe(parsed.args.dir);
    expect(properties.versionHeader?.default).toBe(parsed.args.versionHeader);
    expect(properties.versionHeader?.default).toBe(DEFAULT_VERSION_HEADER);

    // A name is required by both: the schema says so, and the parser refuses to
    // invent one.
    expect(parseInitArgs([]).ok).toBe(false);
  });

  it("mirrors add_endpoint's positional, --dir and --print field by field", async () => {
    const listed = await client.tools();
    const add = listed.tools.find((tool) => tool.name === "add_endpoint");
    const properties = add?.inputSchema.properties ?? {};
    const parsed = parseAddEndpointArgs(["get-product.endpoint.json"]);

    expect(Object.keys(properties).sort()).toEqual(["dir", "documentPath", "print"]);
    expect(add?.inputSchema.required).toEqual(["documentPath"]);

    expect(properties.documentPath?.type).toBe("string");
    expect(properties.dir?.type).toBe("string");
    expect(properties.print?.type).toBe("boolean");

    if (!parsed.ok) {
      throw new Error(`the CLI refused what the schema accepts: ${parsed.message}`);
    }
    expect(properties.dir?.default).toBe(parsed.args.dir);
    expect(properties.print?.default).toBe(parsed.args.print);

    // The positional the CLI requires is the field the schema requires, and no
    // option the CLI does not have appears in the schema.
    expect(parseAddEndpointArgs([]).ok).toBe(false);
  });
});
