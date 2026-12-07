/**
 * `add endpoint` arguments, parsed without any library.
 *
 * `--print` writes nothing: it answers "which files would this document create",
 * which is the question an author asks before letting a generator touch a
 * project. Every rejection is a usage error the caller exits 2 on.
 */

export type AddEndpointArgs = {
  /** Path to the endpoint document. */
  documentPath: string;
  /** Project root the endpoint is emitted into. */
  dir: string;
  /** Report the plan instead of writing it. */
  print: boolean;
};

export type AddEndpointArgsResult =
  | { ok: true; args: AddEndpointArgs }
  | { ok: false; message: string };

export function parseAddEndpointArgs(argv: readonly string[]): AddEndpointArgsResult {
  const positional: string[] = [];
  let dir: string | undefined;
  let print = false;

  for (let index = 0; index < argv.length; index += 1) {
    const token = argv[index];
    if (token === undefined) {
      continue;
    }

    if (token === "--print") {
      print = true;
      continue;
    }

    if (token === "--dir") {
      const value = argv[index + 1];
      if (value === undefined) {
        return { ok: false, message: "--dir needs a value" };
      }
      dir = value;
      index += 1;
      continue;
    }

    if (token.startsWith("-")) {
      return { ok: false, message: `${token} is not a supported option` };
    }

    positional.push(token);
  }

  const documentPath = positional[0];
  if (documentPath === undefined) {
    return {
      ok: false,
      message: "a document path is required: add endpoint <document.json>",
    };
  }
  if (positional.length > 1) {
    return { ok: false, message: `unexpected argument "${positional[1]}"` };
  }

  return { ok: true, args: { documentPath, dir: dir ?? ".", print } };
}
