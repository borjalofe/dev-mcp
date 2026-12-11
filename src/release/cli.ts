import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { checkReleaseTag, type TagVerdict } from "./tag.js";

/**
 * The command the release workflow calls: tag in, exit code out.
 *
 * Exit codes: 0 the tag is the version in the manifest, 1 the tag is not, 2 the
 * invocation or the manifest is unusable. Everything the workflow needs is the
 * code, so a failure fails the step whatever the message says.
 *
 * The version is read from the manifest beside this build rather than passed in:
 * the workflow supplies the tag and nothing else, so the value the tag is compared
 * against is the one the commit carries. `run` takes it as an argument so the exit
 * codes are testable without a filesystem.
 */
export type ReleaseTagIo = {
  out(text: string): void;
  err(text: string): void;
};

const USAGE = "usage: node dist/release/cli.js <tag>\n";

export function run(argv: string[], version: string, io: ReleaseTagIo): number {
  if (argv.length !== 1) {
    io.err(USAGE);
    return 2;
  }
  if (version === "") {
    io.err("package.json carries no version string\n");
    return 2;
  }
  const tag = argv[0] ?? "";
  const verdict: TagVerdict = checkReleaseTag(tag, version);
  if (!verdict.ok) {
    io.err(`${verdict.reason}\n`);
    return 1;
  }
  io.out(`releasing ${verdict.version} from tag ${tag}\n`);
  return 0;
}

const MANIFEST = new URL("../../package.json", import.meta.url);

async function versionOf(): Promise<string> {
  const manifest: unknown = JSON.parse(await readFile(MANIFEST, "utf8"));
  if (typeof manifest !== "object" || manifest === null) {
    return "";
  }
  const { version } = manifest as { version?: unknown };
  return typeof version === "string" ? version : "";
}

async function main(argv: string[]): Promise<number> {
  const io: ReleaseTagIo = {
    out: (text) => process.stdout.write(text),
    err: (text) => process.stderr.write(text),
  };
  let version: string;
  try {
    version = await versionOf();
  } catch {
    // A manifest that does not parse is unusable input, not a wrong tag: saying so
    // is more useful than the stack JSON.parse would print, and exit 2 already
    // means "this invocation cannot decide".
    io.err("package.json could not be read\n");
    return 2;
  }
  return run(argv, version, io);
}

// Only the entry point runs the command. Importing this module to test `run` must
// not print a usage line or set the host's exit code, which is what an unguarded
// top-level call did.
const invoked = process.argv[1];
if (invoked !== undefined && resolve(invoked) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
