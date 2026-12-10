/**
 * `init` arguments, parsed without any library.
 *
 * Every rejection is a usage error the caller reports and exits 2 on: an option
 * we do not know, a value we cannot use, or a missing name. Silently ignoring an
 * unknown flag is how a typo becomes a project generated with the wrong settings.
 */

export const DEFAULT_VERSION_HEADER = "X-API-Version";

/**
 * The two rules a value has to satisfy, exported so the MCP tool schema mirrors
 * the CLI instead of restating it: a second copy of a validator is a second
 * answer to the same question.
 */
export const PACKAGE_NAME = /^[a-z0-9][a-z0-9._-]*$/;
export const HEADER_NAME = /^[A-Za-z][A-Za-z0-9-]*$/;

export type InitArgs = {
  name: string;
  dir: string;
  versionHeader: string;
};

export type InitArgsResult = { ok: true; args: InitArgs } | { ok: false; message: string };

const VALUED_OPTIONS: Readonly<Record<string, keyof InitArgs>> = {
  "--name": "name",
  "--dir": "dir",
  "--version-header": "versionHeader",
};

export function parseInitArgs(argv: readonly string[]): InitArgsResult {
  const values: Partial<Record<keyof InitArgs, string>> = {};

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) {
      continue;
    }

    const key = VALUED_OPTIONS[token];
    if (key === undefined) {
      return token.startsWith("-")
        ? { ok: false, message: `${token} is not a supported option` }
        : { ok: false, message: `unexpected argument "${token}"` };
    }

    const value = argv[index + 1];
    if (value === undefined) {
      return { ok: false, message: `${token} needs a value` };
    }
    values[key] = value;
    index += 1;
  }

  const name = values.name;
  if (name === undefined) {
    return { ok: false, message: "--name is required: init needs a project name" };
  }
  if (!PACKAGE_NAME.test(name)) {
    return {
      ok: false,
      message: `"${name}" is not a valid package name: use lowercase letters, digits, dot, dash or underscore`,
    };
  }

  const versionHeader = values.versionHeader ?? DEFAULT_VERSION_HEADER;
  if (!HEADER_NAME.test(versionHeader)) {
    return { ok: false, message: `"${versionHeader}" is not a valid HTTP header name` };
  }

  return { ok: true, args: { name, dir: values.dir ?? ".", versionHeader } };
}
